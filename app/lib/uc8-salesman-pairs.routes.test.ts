/**
 * Combined salesman=cpg:X,bf:Y pairs. Kitchen fixtures: CPG 14 + BF 18.
 * Collision code 14 exists in both tenants and must not merge.
 */
import assert from "node:assert/strict";
import { after, afterEach, before, mock, test } from "node:test";
import { parseYearMonth } from "./parseYearMonth";
import type { SqlCall } from "./auth/salesmanScopeRouteHarness";
import { SALESMAN_NOT_IN_SCOPE, TENANT_NOT_IN_MEMBERSHIPS } from "./tenantScopeConstants";

const sqlCalls: SqlCall[] = [];

mock.module(new URL("../../auth.ts", import.meta.url).href, {
  namedExports: {
    auth: async function () {
      return sessionBox.current;
    },
    handlers: {},
    signIn: async function () {},
    signOut: async function () {},
  },
});

mock.module(new URL("./db.ts", import.meta.url).href, {
  namedExports: {
    getSql: function () {
      return createFixtureSql(sqlCalls);
    },
    parseYearMonth: parseYearMonth,
  },
});

process.env.DATABASE_URL = process.env.DATABASE_URL || "postgres://salesman-pairs-route-test";

const CPG_ID = "11111111-1111-1111-1111-111111111111";
const BF_ID = "22222222-2222-2222-2222-222222222222";
const USER_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";

const MEMBERSHIPS = [
  { id: CPG_ID, tag: "cpg", name: "CPG" },
  { id: BF_ID, tag: "bf", name: "BF" },
];

const CPG14 = { invoiceCount: 900, totalRevenue: 900000.14, totalGp: 180000.14, activeCustomers: 90 };
const BF18 = { invoiceCount: 400, totalRevenue: 250000.18, totalGp: 80000.18, activeCustomers: 40 };
const PAIR = {
  invoiceCount: CPG14.invoiceCount + BF18.invoiceCount,
  totalRevenue: CPG14.totalRevenue + BF18.totalRevenue,
  totalGp: CPG14.totalGp + BF18.totalGp,
  activeCustomers: CPG14.activeCustomers + BF18.activeCustomers,
};
const EMPTY = { invoiceCount: 0, totalRevenue: 0, totalGp: 0, activeCustomers: 0 };
const SEP = {
  cpg: { invoiceCount: 2233, totalRevenue: 1441965.78, totalGp: 324535.68, activeCustomers: 440 },
  bf: { invoiceCount: 1075, totalRevenue: 406866.74, totalGp: 122730.71, activeCustomers: 314 },
  combined: { invoiceCount: 3308, totalRevenue: 1848832.52, totalGp: 447266.39, activeCustomers: 754 },
};

const FILTER_ROWS = [
  { tenant_tag: "cpg", value: "14", label: "CPG Fourteen" },
  { tenant_tag: "bf", value: "14", label: "BF Fourteen" },
  { tenant_tag: "bf", value: "18", label: "BF Eighteen" },
  { tenant_tag: "cpg", value: "12", label: "CPG Twelve" },
];

type SessionKind = "pair" | "collision" | "zero" | "admin" | "master" | "demo" | "single";

const sessionBox: { current: ReturnType<typeof sessionFor> } = { current: sessionFor("pair") };

function sessionFor(kind: SessionKind) {
  const demo = kind === "demo";
  const master = kind === "master";
  const single = kind === "single";
  return {
    user: {
      userId: USER_ID,
      username: kind,
      isMaster: master,
      forceDemo: demo,
      tenantId: CPG_ID,
      tenantCompanyTag: "cpg",
      tenantName: "CPG",
      tenantSelection: single || master || demo ? CPG_ID : "all",
      allowedTenantIds: single ? [CPG_ID] : [CPG_ID, BF_ID],
      allowedTabs: null,
      allowedProducts: ["bi"],
      userType: kind === "admin" || master || demo ? "tenant_admin" : "salesman",
      slsmanCodes: kind === "single" ? ["14"] : [],
    },
  };
}

function salesmanRows(kind: SessionKind) {
  if (kind === "admin" || kind === "master" || kind === "demo") return [];
  if (kind === "single") {
    return [{ userId: USER_ID, tenantId: CPG_ID, userType: "salesman" as const, slsmanCodes: ["14"] }];
  }
  if (kind === "zero") {
    return [
      { userId: USER_ID, tenantId: CPG_ID, userType: "salesman" as const, slsmanCodes: [] },
      { userId: USER_ID, tenantId: BF_ID, userType: "salesman" as const, slsmanCodes: ["18"] },
    ];
  }
  if (kind === "collision") {
    return [
      { userId: USER_ID, tenantId: CPG_ID, userType: "salesman" as const, slsmanCodes: ["14"] },
      { userId: USER_ID, tenantId: BF_ID, userType: "salesman" as const, slsmanCodes: ["18"] },
    ];
  }
  return [
    { userId: USER_ID, tenantId: CPG_ID, userType: "salesman" as const, slsmanCodes: ["14"] },
    { userId: USER_ID, tenantId: BF_ID, userType: "salesman" as const, slsmanCodes: ["18"] },
  ];
}

function codesByTag(values: unknown[]): Record<string, string> | null {
  for (let i = 0; i < values.length - 2; i++) {
    const tags = values[i];
    const restricted = values[i + 1];
    const csv = values[i + 2];
    if (!Array.isArray(tags) || !Array.isArray(csv) || tags.length !== csv.length) continue;
    if (!Array.isArray(restricted) || typeof restricted[0] !== "boolean") continue;
    const hasCpg = tags.some(function (t) {
      return String(t).toLowerCase() === "cpg";
    });
    const hasBf = tags.some(function (t) {
      return String(t).toLowerCase() === "bf";
    });
    if (!hasCpg && !hasBf) continue;
    const out: Record<string, string> = {};
    for (let t = 0; t < tags.length; t++) out[String(tags[t]).toLowerCase()] = String(csv[t] || "");
    return out;
  }
  return null;
}

function kitchenFromCodes(codes: Record<string, string> | null, tags: string[]): typeof PAIR {
  if (!codes) {
    if (tags.length === 1 && tags[0] === "cpg") return SEP.cpg;
    if (tags.length === 1 && tags[0] === "bf") return SEP.bf;
    return SEP.combined;
  }
  const cpg = (codes.cpg || "").split(",").indexOf("14") >= 0 ? CPG14 : EMPTY;
  const bf = (codes.bf || "").split(",").indexOf("18") >= 0 ? BF18 : EMPTY;
  if (tags.length === 1 && tags[0] === "cpg") return cpg;
  if (tags.length === 1 && tags[0] === "bf") return bf;
  return {
    invoiceCount: cpg.invoiceCount + bf.invoiceCount,
    totalRevenue: cpg.totalRevenue + bf.totalRevenue,
    totalGp: cpg.totalGp + bf.totalGp,
    activeCustomers: cpg.activeCustomers + bf.activeCustomers,
  };
}

function tagsFromValues(values: unknown[]): string[] {
  const tags: string[] = [];
  for (let i = 0; i < values.length; i++) {
    const value = values[i];
    if (Array.isArray(value)) {
      for (let t = 0; t < value.length; t++) {
        const tag = String(value[t] || "").toLowerCase();
        if ((tag === "cpg" || tag === "bf") && tags.indexOf(tag) < 0) tags.push(tag);
      }
    } else {
      const tag = String(value || "").toLowerCase();
      if ((tag === "cpg" || tag === "bf") && tags.indexOf(tag) < 0) tags.push(tag);
    }
  }
  tags.sort();
  return tags;
}

function kitchenRow(kpi: typeof PAIR, tag: string) {
  return {
    invoice_count: kpi.invoiceCount,
    mdse_amt: kpi.totalRevenue,
    active_customers: kpi.activeCustomers,
    total_gp: kpi.totalGp,
    current_mdse: kpi.totalRevenue,
    current_count: kpi.invoiceCount,
    prev_mdse: 0,
    prev_count: 0,
    prior_period_mdse: 0,
    prior_period_count: 0,
    max_inv_date: "2026-09-30",
    first_inv_date: "2024-01-01",
    month: "2026-09",
    revenue: kpi.totalRevenue,
    invoices: kpi.invoiceCount,
    tenant_tag: tag,
    value: "14",
    label: "Fourteen",
  };
}

function createFixtureSql(calls: SqlCall[]) {
  function sql(strings: TemplateStringsArray | string, ...values: unknown[]) {
    const parts = typeof strings === "string" ? [strings] : Array.from(strings);
    calls.push({ strings: parts, values: values });
    const text = parts.join(" ");
    const tags = tagsFromValues(values);
    const codes = codesByTag(values);
    const kpi = kitchenFromCodes(codes, tags);
    const tag = tags.length === 1 ? tags[0] : "bf";
    if (/slmn_name_full|tenant_tag/i.test(text) && /slsman/i.test(text)) {
      return Promise.resolve(FILTER_ROWS.slice());
    }
    return Promise.resolve([kitchenRow(kpi, tag)]);
  }
  (sql as { transaction?: (fn: (inner: typeof sql) => unknown) => Promise<unknown> }).transaction = function (fn) {
    return Promise.resolve(fn(sql));
  };
  return sql;
}

function req(path: string, query = "") {
  return new Request("http://local.test" + path + (query ? "?" + query : ""));
}

async function readRes(res: Response) {
  const json = await res.json().catch(function () {
    return {};
  });
  return { status: res.status, body: json };
}

const handlers: {
  kpis?: (request: Request) => Promise<Response>;
  filters?: (request: Request) => Promise<Response>;
} = {};

let setTenantScopeReadersForTests: typeof import("./tenant-scope").setTenantScopeReadersForTests;
let setSessionAuthForTests: typeof import("./auth/sessionTenant").setSessionAuthForTests;
let kind: SessionKind = "pair";

function installReaders() {
  setTenantScopeReadersForTests({
    memberships: async function () {
      return kind === "single" ? [MEMBERSHIPS[0]] : MEMBERSHIPS.slice();
    },
    salesmanScopes: async function () {
      return salesmanRows(kind);
    },
    productAccess: async function () {
      return ["bi"];
    },
    scopeReadable: async function () {
      return true;
    },
    salesmanCatalog: async function () {
      return FILTER_ROWS.map(function (row) {
        return { slsman: row.value, name: row.label, tenantTag: row.tenant_tag };
      });
    },
  });
  sessionBox.current = sessionFor(kind);
}

before(async function () {
  const scopeMod = await import("./tenant-scope");
  const sessionMod = await import("./auth/sessionTenant");
  setTenantScopeReadersForTests = scopeMod.setTenantScopeReadersForTests;
  setSessionAuthForTests = sessionMod.setSessionAuthForTests;
  setSessionAuthForTests(async function () {
    return sessionBox.current;
  });
  kind = "pair";
  installReaders();
  handlers.kpis = (await import("../api/kpis/route.ts")).GET as (request: Request) => Promise<Response>;
  handlers.filters = (await import("../api/filters/route.ts")).GET as (request: Request) => Promise<Response>;
});

afterEach(function () {
  sqlCalls.length = 0;
  kind = "pair";
  installReaders();
});

after(function () {
  if (setTenantScopeReadersForTests) setTenantScopeReadersForTests(null);
  if (setSessionAuthForTests) setSessionAuthForTests(null);
});

async function kpis(query: string) {
  sqlCalls.length = 0;
  return readRes(await handlers.kpis!(req("/api/kpis", query)));
}

async function filters(query: string) {
  sqlCalls.length = 0;
  return readRes(await handlers.filters!(req("/api/filters", query)));
}

test("combined CPG 14 + BF 18 equals CPG(14)+BF(18); cpg:14 zeros BF", async function () {
  kind = "pair";
  installReaders();
  const both = await kpis("year=2026&month=9");
  assert.equal(both.status, 200, String(both.body.error || ""));
  assert.equal(both.body.totalRevenue, PAIR.totalRevenue);
  assert.equal(both.body.invoiceCount, PAIR.invoiceCount);

  const cpgOnly = await kpis("year=2026&month=9&salesman=cpg:14");
  assert.equal(cpgOnly.status, 200, String(cpgOnly.body.error || ""));
  assert.equal(cpgOnly.body.totalRevenue, CPG14.totalRevenue);
  assert.equal(cpgOnly.body.invoiceCount, CPG14.invoiceCount);

  const pairs = await kpis("year=2026&month=9&salesman=cpg:14,bf:18");
  assert.equal(pairs.status, 200);
  assert.equal(pairs.body.totalRevenue, PAIR.totalRevenue);
});

test("collision: CPG 14 is not BF 14; bf:14 tampers 403; bare 14 stays CPG", async function () {
  kind = "collision";
  installReaders();
  const both = await kpis("year=2026&month=9");
  assert.equal(both.body.totalRevenue, PAIR.totalRevenue, "BF-14 rows are not in the lock");

  const tamper = await kpis("year=2026&month=9&salesman=bf:14");
  assert.equal(tamper.status, 403);
  assert.equal(tamper.body.error, SALESMAN_NOT_IN_SCOPE);

  const bare = await kpis("year=2026&month=9&salesman=14");
  assert.equal(bare.status, 200, String(bare.body.error || ""));
  assert.equal(bare.body.totalRevenue, CPG14.totalRevenue);

  kind = "admin";
  installReaders();
  const admin = await kpis("year=2026&month=9&salesman=cpg:14");
  assert.equal(admin.status, 200, String(admin.body.error || ""));
  assert.equal(admin.body.totalRevenue, CPG14.totalRevenue);
});

test("tamper foreign tenant or malformed pair is 403/400", async function () {
  kind = "pair";
  installReaders();
  const foreignTenant = await kpis("year=2026&month=9&salesman=aa:1");
  assert.equal(foreignTenant.status, 403);
  assert.equal(foreignTenant.body.error, TENANT_NOT_IN_MEMBERSHIPS);

  const foreignCode = await kpis("year=2026&month=9&salesman=cpg:99");
  assert.equal(foreignCode.status, 403);
  assert.equal(foreignCode.body.error, SALESMAN_NOT_IN_SCOPE);

  const malformed = await kpis("year=2026&month=9&salesman=cpg:");
  assert.equal(malformed.status, 400);
});

test("zero-code CPG tenant returns empty and rejects cpg:anything", async function () {
  kind = "zero";
  installReaders();
  const omit = await kpis("year=2026&month=9");
  assert.equal(omit.status, 200, String(omit.body.error || ""));
  assert.equal(omit.body.totalRevenue, BF18.totalRevenue);

  const tamper = await kpis("year=2026&month=9&salesman=cpg:14");
  assert.equal(tamper.status, 403);
});

test("combined /api/filters labels CPG – X and does not merge 14/14", async function () {
  kind = "pair";
  installReaders();
  const combined = await filters("year=2026&month=9");
  assert.equal(combined.status, 200, String(combined.body.error || ""));
  const opts = combined.body.salesmanOptions || [];
  const values = opts.map(function (row: { value: string }) {
    return row.value;
  });
  assert.deepEqual(values, ["cpg:14", "bf:18"]);
  assert.match(String(opts[0].label), /^CPG \u2013 14/);
  assert.equal(
    opts.some(function (row: { value: string }) {
      return row.value === "14";
    }),
    false
  );

  kind = "single";
  installReaders();
  const single = await filters("year=2026&month=9&tenant=cpg");
  assert.equal(single.status, 200, String(single.body.error || ""));
  const singleVals = (single.body.salesmanOptions || []).map(function (row: { value: string }) {
    return row.value;
  });
  assert.deepEqual(singleVals, ["14"]);
});

test("Master and Demo stay unrestricted single-tenant", async function () {
  kind = "master";
  installReaders();
  const master = await kpis("year=2026&month=9");
  assert.equal(master.status, 200, String(master.body.error || ""));
  assert.equal(master.body.totalRevenue, SEP.cpg.totalRevenue);

  kind = "demo";
  installReaders();
  const demo = await kpis("year=2026&month=9");
  assert.equal(demo.status, 200, String(demo.body.error || ""));
  assert.equal(demo.body.totalRevenue, SEP.cpg.totalRevenue);
});
