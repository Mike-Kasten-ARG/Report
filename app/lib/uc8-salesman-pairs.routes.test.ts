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
const BF14 = { invoiceCount: 80, totalRevenue: 14000.14, totalGp: 4000.14, activeCustomers: 12 };
const BF18 = { invoiceCount: 400, totalRevenue: 250000.18, totalGp: 80000.18, activeCustomers: 40 };
const CPG44 = { invoiceCount: 71, totalRevenue: 52856.86, totalGp: 12000.44, activeCustomers: 22 };
const BF18_FOOTBALL = { invoiceCount: 135, totalRevenue: 46527.37, totalGp: 11000.18, activeCustomers: 30 };
const PAIR = {
  invoiceCount: CPG14.invoiceCount + BF18.invoiceCount,
  totalRevenue: CPG14.totalRevenue + BF18.totalRevenue,
  totalGp: CPG14.totalGp + BF18.totalGp,
  activeCustomers: CPG14.activeCustomers + BF18.activeCustomers,
};
const CROSS = {
  invoiceCount: CPG44.invoiceCount + BF18_FOOTBALL.invoiceCount,
  totalRevenue: CPG44.totalRevenue + BF18_FOOTBALL.totalRevenue,
  totalGp: CPG44.totalGp + BF18_FOOTBALL.totalGp,
  activeCustomers: CPG44.activeCustomers + BF18_FOOTBALL.activeCustomers,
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
  { tenant_tag: "cpg", value: "44", label: "CPG Forty Four" },
];

type SessionKind = "pair" | "collision" | "zero" | "admin" | "master" | "demo" | "single" | "cross" | "mixed";

const sessionBox: { current: ReturnType<typeof sessionFor> } = { current: sessionFor("pair") };

function sessionFor(kind: SessionKind) {
  const demo = kind === "demo";
  const master = kind === "master";
  const single = kind === "single";
  const jwtBf = kind === "cross";
  return {
    user: {
      userId: USER_ID,
      username: kind,
      isMaster: master,
      forceDemo: demo,
      tenantId: jwtBf ? BF_ID : CPG_ID,
      tenantCompanyTag: jwtBf ? "bf" : "cpg",
      tenantName: jwtBf ? "BF" : "CPG",
      tenantSelection: single || master || demo ? CPG_ID : "all",
      allowedTenantIds: single ? [CPG_ID] : [CPG_ID, BF_ID],
      allowedTabs: null,
      allowedProducts: ["bi"],
      userType: kind === "admin" || kind === "mixed" || master || demo ? "tenant_admin" : "salesman",
      slsmanCodes: kind === "single" ? ["14"] : jwtBf ? ["18"] : kind === "mixed" ? [] : [],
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
  if (kind === "mixed") {
    return [
      { userId: USER_ID, tenantId: CPG_ID, userType: "salesman" as const, slsmanCodes: ["14"] },
      { userId: USER_ID, tenantId: BF_ID, userType: "tenant_admin" as const, slsmanCodes: [] },
    ];
  }
  if (kind === "cross") {
    return [
      { userId: USER_ID, tenantId: CPG_ID, userType: "salesman" as const, slsmanCodes: ["44"] },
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

function hasCode(csv: string | undefined, code: string) {
  const parts = String(csv || "").split(",");
  for (let i = 0; i < parts.length; i++) {
    if (parts[i].trim() === code) return true;
  }
  return false;
}

function addKpi(a: typeof PAIR, b: typeof PAIR) {
  return {
    invoiceCount: a.invoiceCount + b.invoiceCount,
    totalRevenue: a.totalRevenue + b.totalRevenue,
    totalGp: a.totalGp + b.totalGp,
    activeCustomers: a.activeCustomers + b.activeCustomers,
  };
}

function kitchenFromCodes(codes: Record<string, string> | null, tags: string[]): typeof PAIR {
  if (!codes) {
    if (tags.length === 1 && tags[0] === "cpg") return SEP.cpg;
    if (tags.length === 1 && tags[0] === "bf") return SEP.bf;
    return SEP.combined;
  }
  let cpg = EMPTY;
  if (hasCode(codes.cpg, "14")) cpg = addKpi(cpg, CPG14);
  if (hasCode(codes.cpg, "44")) cpg = addKpi(cpg, CPG44);
  let bf = EMPTY;
  if (hasCode(codes.bf, "18")) bf = addKpi(bf, kind === "cross" ? BF18_FOOTBALL : BF18);
  if (hasCode(codes.bf, "14")) bf = addKpi(bf, BF14);
  if (
    kind === "mixed" &&
    tags.indexOf("bf") >= 0 &&
    !hasCode(codes.bf, "18") &&
    !hasCode(codes.bf, "14")
  ) {
    bf = SEP.bf;
  }
  if (tags.length === 1 && tags[0] === "cpg") return cpg;
  if (tags.length === 1 && tags[0] === "bf") return bf;
  return addKpi(cpg, bf);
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
    if (/FROM\s+public\.tenants/i.test(text) && /active IS TRUE/i.test(text) && /deleted_at IS NULL/i.test(text)) {
      const id = String(values[0] || "").trim();
      return Promise.resolve(id ? [{ id: id, name: id, slug: null, company_tag: id, active: true }] : []);
    }
    const tags = tagsFromValues(values);
    const codes = codesByTag(values);
    const kpi = kitchenFromCodes(codes, tags);
    const tag = tags.length === 1 ? tags[0] : "bf";
    if (/GROUP BY/i.test(text) && / as total/i.test(text)) {
      return Promise.resolve([
        {
          tenant_tag: tag,
          salesman: tag === "bf" ? "BF Eighteen" : "CPG Fourteen",
          slsman_codes: tag === "bf" ? "18" : "14",
          total: kpi.totalRevenue,
          count: kpi.invoiceCount,
          avg: kpi.invoiceCount ? kpi.totalRevenue / kpi.invoiceCount : 0,
        },
      ]);
    }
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
  sales?: (request: Request) => Promise<Response>;
  mikes360?: (request: Request) => Promise<Response>;
  drilldown?: (request: Request) => Promise<Response>;
  salesScorecard?: (request: Request) => Promise<Response>;
  salespersonScorecard?: (request: Request) => Promise<Response>;
} = {};

let setTenantScopeReadersForTests: typeof import("./tenant-scope").setTenantScopeReadersForTests;
let setSessionAuthForTests: typeof import("./auth/sessionTenant").setSessionAuthForTests;
let requireApiTenantScope: typeof import("./tenant-scope").requireApiTenantScope;
let bindRequestTenantScope: typeof import("./auth/tenantRequestScope").bindRequestTenantScope;
let resetRequestTenantScopeForTests: typeof import("./auth/tenantRequestScope").resetRequestTenantScopeForTests;
let runAskTool: typeof import("./askTools").runAskTool;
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
  requireApiTenantScope = scopeMod.requireApiTenantScope;
  setSessionAuthForTests = sessionMod.setSessionAuthForTests;
  const bindMod = await import("./auth/tenantRequestScope");
  bindRequestTenantScope = bindMod.bindRequestTenantScope;
  resetRequestTenantScopeForTests = bindMod.resetRequestTenantScopeForTests;
  runAskTool = (await import("./askTools")).runAskTool;
  setSessionAuthForTests(async function () {
    return sessionBox.current;
  });
  kind = "pair";
  installReaders();
  handlers.kpis = (await import("../api/kpis/route.ts")).GET as (request: Request) => Promise<Response>;
  handlers.filters = (await import("../api/filters/route.ts")).GET as (request: Request) => Promise<Response>;
  handlers.sales = (await import("../api/sales/route.ts")).GET as (request: Request) => Promise<Response>;
  handlers.mikes360 = (await import("../api/mikes-360/salesman/route.ts")).GET as (request: Request) => Promise<Response>;
  handlers.drilldown = (await import("../api/drilldown/route.ts")).GET as (request: Request) => Promise<Response>;
  handlers.salesScorecard = (await import("../api/sales-scorecard/route.ts")).GET as (request: Request) => Promise<Response>;
  handlers.salespersonScorecard = (await import("../api/salesperson-scorecard/route.ts")).GET as (
    request: Request
  ) => Promise<Response>;
});

afterEach(function () {
  sqlCalls.length = 0;
  kind = "pair";
  installReaders();
  if (resetRequestTenantScopeForTests) resetRequestTenantScopeForTests();
});

after(function () {
  if (setTenantScopeReadersForTests) setTenantScopeReadersForTests(null);
  if (setSessionAuthForTests) setSessionAuthForTests(null);
  if (resetRequestTenantScopeForTests) resetRequestTenantScopeForTests();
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

function lastBoundCodes() {
  for (let i = sqlCalls.length - 1; i >= 0; i--) {
    const found = codesByTag(sqlCalls[i].values);
    if (found) return found;
  }
  return null;
}

test("collision: CPG 14 is not BF 14; bf:14 tampers 403; bare 14 stays CPG", async function () {
  kind = "collision";
  installReaders();
  const both = await kpis("year=2026&month=9");
  assert.equal(both.body.totalRevenue, PAIR.totalRevenue, "BF-14 rows are not in the lock");
  const bound = lastBoundCodes();
  assert.ok(bound, "collision omit bound codes");
  assert.equal(bound!.cpg, "14");
  assert.equal(bound!.bf, "18");
  assert.notEqual(both.body.totalRevenue, CPG14.totalRevenue + BF14.totalRevenue);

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

  const cpgOnly = await kpis("year=2026&month=9&tenant=cpg");
  assert.equal(cpgOnly.status, 200, String(cpgOnly.body.error || ""));
  assert.equal(cpgOnly.body.totalRevenue, 0);
  assert.equal(cpgOnly.body.invoiceCount, 0);
});

test("restricted salesman CPG[44]+BF[18]: /api/filters returns 200 combined and single-tenant", async function () {
  kind = "cross";
  installReaders();
  const combined = await filters("year=2026&month=9");
  assert.equal(combined.status, 200, "combined /api/filters " + String(combined.body.error || combined.status));
  assert.notEqual(combined.status, 500);
  const combinedVals = (combined.body.salesmanOptions || []).map(function (row: { value: string }) {
    return row.value;
  });
  assert.equal(
    combinedVals.some(function (value: string) {
      return value === "cpg:44";
    }),
    true,
    "combined options include cpg:44, got " + combinedVals.join(",")
  );
  assert.equal(
    combinedVals.some(function (value: string) {
      return value === "bf:18";
    }),
    true,
    "combined options include bf:18, got " + combinedVals.join(",")
  );

  const cpg = await filters("year=2026&month=9&tenant=cpg");
  assert.equal(cpg.status, 200, "CPG /api/filters " + String(cpg.body.error || cpg.status));
  const cpgVals = (cpg.body.salesmanOptions || []).map(function (row: { value: string }) {
    return row.value;
  });
  assert.deepEqual(cpgVals, ["44"]);

  const bf = await filters("year=2026&month=9&tenant=bf");
  assert.equal(bf.status, 200, "BF /api/filters " + String(bf.body.error || bf.status));
  const bfVals = (bf.body.salesmanOptions || []).map(function (row: { value: string }) {
    return row.value;
  });
  assert.deepEqual(bfVals, ["18"]);
});

test("bare /api/filters returns 200 for a restricted salesman combined and single", async function () {
  kind = "cross";
  installReaders();
  const combined = await filters("");
  assert.equal(combined.status, 200, "bare combined /api/filters " + String(combined.body.error || combined.status));
  assert.notEqual(combined.status, 500);
  const combinedVals = (combined.body.salesmanOptions || []).map(function (row: { value: string }) {
    return row.value;
  });
  assert.equal(combinedVals.indexOf("cpg:44") >= 0, true, "bare combined options " + combinedVals.join(","));
  assert.equal(combinedVals.indexOf("bf:18") >= 0, true, "bare combined options " + combinedVals.join(","));
  const dateBinds = sqlCalls.filter(function (call) {
    return call.values.some(function (value) {
      return value === null;
    });
  });
  assert.equal(dateBinds.length > 0, true, "bare /api/filters should bind null dates, not the YoY window");

  const cpg = await filters("tenant=cpg");
  assert.equal(cpg.status, 200, "bare CPG /api/filters " + String(cpg.body.error || cpg.status));
  assert.deepEqual(
    (cpg.body.salesmanOptions || []).map(function (row: { value: string }) {
      return row.value;
    }),
    ["44"]
  );

  const bf = await filters("tenant=bf");
  assert.equal(bf.status, 200, "bare BF /api/filters " + String(bf.body.error || bf.status));
  assert.deepEqual(
    (bf.body.salesmanOptions || []).map(function (row: { value: string }) {
      return row.value;
    }),
    ["18"]
  );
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

test("Football user CPG[44]+BF[18] with JWT on BF: CPG-only is 44, BF-only is 18", async function () {
  kind = "cross";
  installReaders();
  const combined = await kpis("year=2026&month=9");
  assert.equal(combined.status, 200, String(combined.body.error || ""));
  assert.equal(combined.body.totalRevenue, CROSS.totalRevenue);
  assert.equal(combined.body.invoiceCount, CROSS.invoiceCount);
  const bound = lastBoundCodes();
  assert.ok(bound);
  assert.equal(bound!.cpg, "44");
  assert.equal(bound!.bf, "18");

  const cpg = await kpis("year=2026&month=9&tenant=cpg");
  assert.equal(cpg.status, 200, String(cpg.body.error || ""));
  assert.equal(cpg.body.totalRevenue, CPG44.totalRevenue);
  assert.equal(cpg.body.invoiceCount, CPG44.invoiceCount);
  const cpgBound = lastBoundCodes();
  assert.ok(cpgBound);
  assert.equal(cpgBound!.cpg, "44");
  assert.equal(cpgBound!.bf == null || cpgBound!.bf === "", true);

  const bf = await kpis("year=2026&month=9&tenant=bf");
  assert.equal(bf.status, 200, String(bf.body.error || ""));
  assert.equal(bf.body.totalRevenue, BF18_FOOTBALL.totalRevenue);
  assert.equal(bf.body.invoiceCount, BF18_FOOTBALL.invoiceCount);

  const cpgFilters = await filters("year=2026&month=9&tenant=cpg");
  assert.equal(cpgFilters.status, 200, String(cpgFilters.body.error || ""));
  const labels = (cpgFilters.body.salesmanOptions || []).map(function (row: { value: string; label: string }) {
    return row.value + ":" + row.label;
  });
  assert.ok(
    labels.some(function (row: string) {
      return row.indexOf("44") === 0 && row.indexOf("Forty Four") >= 0;
    }),
    "CPG chip names 44 from CPG salesman table, not a bare code: " + labels.join(",")
  );
});

test("restricted name tokens resolve to in-scope codes and 403 when the name is out of scope", async function () {
  kind = "cross";
  installReaders();
  const cpgName = await kpis("year=2026&month=9&tenant=cpg&salesman=" + encodeURIComponent("CPG Forty Four"));
  assert.equal(cpgName.status, 200, String(cpgName.body.error || ""));
  assert.equal(cpgName.body.totalRevenue, CPG44.totalRevenue);
  const cpgBound = lastBoundCodes();
  assert.ok(cpgBound);
  assert.equal(cpgBound!.cpg, "44");

  const cpgPairName = await kpis("year=2026&month=9&tenant=cpg&salesman=" + encodeURIComponent("cpg:CPG Forty Four"));
  assert.equal(cpgPairName.status, 200, String(cpgPairName.body.error || ""));
  assert.equal(cpgPairName.body.totalRevenue, CPG44.totalRevenue);

  const bfName = await kpis("year=2026&month=9&tenant=bf&salesman=" + encodeURIComponent("BF Eighteen"));
  assert.equal(bfName.status, 200, String(bfName.body.error || ""));
  assert.equal(bfName.body.totalRevenue, BF18_FOOTBALL.totalRevenue);

  const foreignName = await kpis("year=2026&month=9&tenant=cpg&salesman=" + encodeURIComponent("BF Eighteen"));
  assert.equal(foreignName.status, 403, String(foreignName.body.error || foreignName.status));
  assert.equal(foreignName.body.error, SALESMAN_NOT_IN_SCOPE);

  const foreignPair = await kpis("year=2026&month=9&tenant=cpg&salesman=" + encodeURIComponent("cpg:BF Eighteen"));
  assert.equal(foreignPair.status, 403, String(foreignPair.body.error || foreignPair.status));
  assert.equal(foreignPair.body.error, SALESMAN_NOT_IN_SCOPE);
});

test("collision CPG-only excludes BF-14 and BF-only excludes CPG-14", async function () {
  kind = "collision";
  installReaders();
  const cpg = await kpis("year=2026&month=9&tenant=cpg");
  assert.equal(cpg.status, 200, String(cpg.body.error || ""));
  assert.equal(cpg.body.totalRevenue, CPG14.totalRevenue);
  const cpgBound = lastBoundCodes();
  assert.ok(cpgBound);
  assert.equal(cpgBound!.cpg, "14");
  assert.notEqual(cpg.body.totalRevenue, CPG14.totalRevenue + BF14.totalRevenue);

  const bf = await kpis("year=2026&month=9&tenant=bf");
  assert.equal(bf.status, 200, String(bf.body.error || ""));
  assert.equal(bf.body.totalRevenue, BF18.totalRevenue);
  const bfBound = lastBoundCodes();
  assert.ok(bfBound);
  assert.equal(bfBound!.bf, "18");
  assert.notEqual(bf.body.totalRevenue, BF14.totalRevenue);
});

test("tamper 403s on sales, drills, 360, and scorecards", async function () {
  kind = "pair";
  installReaders();
  const paths: Array<[keyof typeof handlers, string, string]> = [
    ["sales", "/api/sales", "year=2026&month=9&salesman=bf:14"],
    ["kpis", "/api/kpis", "year=2026&month=9&salesman=cpg:99"],
    ["mikes360", "/api/mikes-360/salesman", "core=1&tenant=cpg&salesman=76"],
    ["drilldown", "/api/drilldown", "dash=invoice&tenant=cpg&salesman=bf:14"],
    ["salesScorecard", "/api/sales-scorecard", "year=2026&month=9&tenant=cpg&salesman=99"],
    ["salespersonScorecard", "/api/salesperson-scorecard", "year=2026&month=9&tenant=cpg&salesman=bf:14"],
  ];
  for (let i = 0; i < paths.length; i++) {
    const name = paths[i][0];
    const path = paths[i][1];
    const query = paths[i][2];
    sqlCalls.length = 0;
    const got = await readRes(await handlers[name]!(req(path, query)));
    assert.equal(got.status, 403, name + " " + String(got.body.error || got.status));
    assert.ok(
      got.body.error === SALESMAN_NOT_IN_SCOPE || got.body.error === TENANT_NOT_IN_MEMBERSHIPS,
      name + " error " + String(got.body.error)
    );
  }
});

test("mixed CPG salesman + BF admin: combined is CPG(14)+all BF, not CPG-only", async function () {
  kind = "mixed";
  installReaders();
  const combined = await kpis("year=2026&month=9");
  assert.equal(combined.status, 200, String(combined.body.error || ""));
  assert.equal(combined.body.totalRevenue, CPG14.totalRevenue + SEP.bf.totalRevenue);
  const cpg = await kpis("year=2026&month=9&tenant=cpg");
  assert.equal(cpg.body.totalRevenue, CPG14.totalRevenue);
  const bf = await kpis("year=2026&month=9&tenant=bf");
  assert.equal(bf.body.totalRevenue, SEP.bf.totalRevenue);

  resetRequestTenantScopeForTests();
  const gated = await requireApiTenantScope(req("/api/ask"));
  assert.equal(gated.ok, true);
  if (!gated.ok) throw new Error("mixed ask gate");
  bindRequestTenantScope({ scope: gated.scope, tenant: gated.tenant });
  const invoice = await runAskTool("get_invoice_kpis", {
    request: req("/api/ask"),
    companyTag: null,
    tenantScope: gated.scope,
    tenantId: "",
    year: "2026",
    month: "9",
    salesman: "all",
    branch: "all",
    productLine: "all",
    priceGroup: "all",
  }, {});
  assert.equal(invoice.ok, true, String(invoice.error || ""));
  assert.equal(invoice.data.totalRevenue, combined.body.totalRevenue, "combined Ask equals combined /api/kpis");

  const sales = await runAskTool("get_sales", {
    request: req("/api/ask"),
    companyTag: null,
    tenantScope: gated.scope,
    tenantId: "",
    year: "2026",
    month: "9",
    salesman: "all",
    branch: "all",
    productLine: "all",
    priceGroup: "all",
  }, {});
  assert.equal(sales.ok, true, String(sales.error || ""));
  assert.equal(sales.data.total, combined.body.totalRevenue, "restricted combined get_sales matches kpis");

  resetRequestTenantScopeForTests();
  const cpgAsk = await requireApiTenantScope(req("/api/ask", "tenant=cpg"));
  assert.equal(cpgAsk.ok, true);
  if (!cpgAsk.ok) throw new Error("cpg ask");
  bindRequestTenantScope({ scope: cpgAsk.scope, tenant: cpgAsk.tenant });
  const { requireApiTenant } = await import("./auth/sessionTenant");
  const cpgInner = await requireApiTenant(new Request("http://ask.local/api/salesperson-scorecard"));
  assert.equal(cpgInner.ok, true);
  if (!cpgInner.ok) throw new Error("cpg inner");
  assert.equal(cpgInner.salesmanScope.mode, "forced");
  assert.deepEqual(cpgInner.salesmanScope.assignedCodes, ["14"]);

  resetRequestTenantScopeForTests();
  const bfAsk = await requireApiTenantScope(req("/api/ask", "tenant=bf"));
  assert.equal(bfAsk.ok, true);
  if (!bfAsk.ok) throw new Error("bf ask");
  bindRequestTenantScope({ scope: bfAsk.scope, tenant: bfAsk.tenant });
  const bfInner = await requireApiTenant(new Request("http://ask.local/api/salesperson-scorecard"));
  assert.equal(bfInner.ok, true);
  if (!bfInner.ok) throw new Error("bf inner");
  assert.equal(bfInner.salesmanScope.mode, "unrestricted", "BF admin is not locked to CPG 14");
});

test("salesman-restricted user get_sales total matches /api/kpis, not LIMIT 20", async function () {
  kind = "single";
  installReaders();
  const scopedKpis = await kpis("year=2026&month=9&tenant=cpg");
  assert.equal(scopedKpis.status, 200, String(scopedKpis.body.error || ""));
  resetRequestTenantScopeForTests();
  const gated = await requireApiTenantScope(req("/api/ask", "tenant=cpg"));
  assert.equal(gated.ok, true);
  if (!gated.ok) throw new Error("restricted get_sales gate");
  bindRequestTenantScope({ scope: gated.scope, tenant: gated.tenant });
  const sales = await runAskTool(
    "get_sales",
    {
      request: req("/api/ask", "tenant=cpg"),
      companyTag: "cpg",
      tenantScope: gated.scope,
      tenantId: CPG_ID,
      year: "2026",
      month: "9",
      salesman: "all",
      branch: "all",
      productLine: "all",
      priceGroup: "all",
    },
    {}
  );
  assert.equal(sales.ok, true, String(sales.error || ""));
  assert.equal(sales.data.total, scopedKpis.body.totalRevenue, "restricted get_sales matches kpis");
  assert.equal(sales.data.partial, undefined);
});
