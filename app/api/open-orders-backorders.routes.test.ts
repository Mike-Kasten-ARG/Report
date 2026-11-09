/**
 * Open Orders Backorder Report: TenantScope + tag:code writer collision.
 * Real handler. SQL is mocked; memberships + salesman scope are injected.
 */
import assert from "node:assert/strict";
import { after, afterEach, before, mock, test } from "node:test";
import { setSessionAuthForTests } from "../lib/auth/sessionTenant";
import { parseYearMonth } from "../lib/parseYearMonth";
import { setTenantScopeReadersForTests } from "../lib/tenant-scope";
import { readHandlerResponse, routeRequest, type SqlCall } from "../lib/auth/salesmanScopeRouteHarness";

const CPG_ID = "11111111-1111-1111-1111-111111111111";
const BF_ID = "22222222-2222-2222-2222-222222222222";
const USER_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const CPG = { id: CPG_ID, tag: "cpg", name: "CPG" };
const BF = { id: BF_ID, tag: "bf", name: "BF" };

type SessionUser = {
  userId: string;
  username: string;
  isMaster: boolean;
  forceDemo: boolean;
  tenantId: string;
  tenantCompanyTag: string;
  tenantName: string;
  tenantSelection: string;
  allowedTenantIds: string[];
  allowedTabs: string[] | null;
  allowedProducts: string[];
  userType: string;
  slsmanCodes: string[];
};

const sessionBox: { current: { user: SessionUser } | null } = { current: null };
const sqlCalls: SqlCall[] = [];
let salesmanRows: Array<{
  userId: string;
  tenantId: string;
  userType: "tenant_admin" | "salesman";
  slsmanCodes: string[];
}> = [];
let productAccessByTenant: Record<string, string[]> | null = null;

function combinedUser(partial?: Partial<SessionUser>): SessionUser {
  return {
    userId: USER_ID,
    username: "pat",
    isMaster: false,
    forceDemo: false,
    tenantId: CPG_ID,
    tenantCompanyTag: "cpg",
    tenantName: "CPG",
    tenantSelection: "all",
    allowedTenantIds: [CPG_ID, BF_ID],
    allowedTabs: null,
    allowedProducts: ["bi", "collections"],
    userType: "tenant_admin",
    slsmanCodes: [],
    ...partial,
  };
}

function useSession(user: SessionUser) {
  sessionBox.current = { user: user };
  setSessionAuthForTests(async function () {
    return sessionBox.current;
  });
}

function installReaders() {
  setTenantScopeReadersForTests({
    memberships: async function () {
      return [CPG, BF];
    },
    salesmanScopes: async function () {
      return salesmanRows.slice();
    },
    scopeReadable: async function () {
      return true;
    },
    productAccess: async function (tenantId) {
      if (productAccessByTenant && tenantId && productAccessByTenant[tenantId]) {
        return productAccessByTenant[tenantId].slice();
      }
      return ["bi", "collections"];
    },
  });
}

function asTags(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (let i = 0; i < value.length; i++) {
    const tag = String(value[i] || "").trim().toLowerCase();
    if (tag === "cpg" || tag === "bf") out.push(tag);
  }
  return out;
}

function tagsFromValues(values: unknown[]): string[] {
  for (let i = 0; i < values.length; i++) {
    const tags = asTags(values[i]);
    if (tags.length) return tags;
  }
  return [];
}

function boundSql(call: { strings: string[]; values: unknown[] }) {
  let out = "";
  for (let i = 0; i < call.strings.length; i++) {
    out += call.strings[i];
    if (i < call.values.length) out += JSON.stringify(call.values[i]);
  }
  return out;
}

function writerFilterFromCall(strings: string[], values: unknown[]) {
  let writer: string | null = null;
  let writerTenant = "";
  for (let i = 0; i < strings.length; i++) {
    if (strings[i].indexOf("NULLIF(TRIM(h.writer)") < 0) continue;
    if (strings[i].indexOf("= LOWER(") < 0) continue;
    writer = values[i] == null ? null : String(values[i]);
    writerTenant = i > 0 && values[i - 1] != null ? String(values[i - 1]) : "";
    break;
  }
  return { writer: writer, writerTenant: writerTenant };
}

const FACT = [
  {
    kind: "kpi",
    tenant_tag: null,
    code: "all",
    name: "",
    lines: 4,
    qty: 10,
    dollars: 200,
    orders: 3,
    avg_age: 12,
    zero_price_lines: 1,
    not_on_po_lines: 2,
    not_on_po_qty: 5,
    not_on_po_dollars: 80,
  },
  {
    kind: "salesman",
    tenant_tag: "cpg",
    code: "44",
    name: "",
    lines: 2,
    qty: 6,
    dollars: 120,
    orders: 1,
    avg_age: 10,
    zero_price_lines: 1,
  },
  {
    kind: "salesman",
    tenant_tag: "bf",
    code: "18",
    name: "",
    lines: 2,
    qty: 4,
    dollars: 80,
    orders: 2,
    avg_age: 14,
    zero_price_lines: 0,
  },
  {
    kind: "writer",
    tenant_tag: "cpg",
    code: "DG",
    name: "DANIEL GRAY",
    lines: 2,
    qty: 6,
    dollars: 120,
    orders: 1,
    avg_age: 10,
    zero_price_lines: 1,
  },
  {
    kind: "writer",
    tenant_tag: "bf",
    code: "DG",
    name: "DANNY GRAY",
    lines: 2,
    qty: 4,
    dollars: 80,
    orders: 2,
    avg_age: 14,
    zero_price_lines: 0,
  },
];

function rowsForSql(sqlText: string, values: unknown[], strings?: string[]) {
  const tags = tagsFromValues(values);
  const use = tags.length ? tags : ["cpg"];
  const writerFilter = writerFilterFromCall(strings || [], values);
  if (/kind/.test(sqlText) && /zero_price_lines/.test(sqlText)) {
    return FACT.filter(function (row) {
      if (row.kind === "kpi") return true;
      if (use.indexOf(String(row.tenant_tag || "")) < 0) return false;
      if (writerFilter.writer && String(row.code) !== writerFilter.writer) {
        if (row.kind === "writer") return false;
      }
      if (writerFilter.writerTenant && row.kind === "writer" && row.tenant_tag !== writerFilter.writerTenant) {
        return false;
      }
      return true;
    });
  }
  if (/slmn_name_full/.test(sqlText)) {
    return [
      { tenant_tag: "cpg", slsman: "44", name: "MAYES, ELLEN" },
      { tenant_tag: "bf", slsman: "18", name: "ELLEN MAYES" },
    ].filter(function (row) {
      return use.indexOf(row.tenant_tag) >= 0;
    });
  }
  if (/h\.writer/.test(sqlText) && /oper_name/.test(sqlText) && /as label/.test(sqlText)) {
    return use.map(function (tag) {
      return {
        tenant_tag: tag,
        label: "DG",
        name: tag === "cpg" ? "DANIEL GRAY" : "DANNY GRAY",
      };
    });
  }
  if (/h\.slsman/.test(sqlText) && /as slsman/.test(sqlText) && !/slmn_name_full/.test(sqlText) && !/kind/.test(sqlText)) {
    return use.map(function (tag) {
      return { tenant_tag: tag, slsman: tag === "cpg" ? "44" : "18" };
    });
  }
  return [];
}

function createWaveSql(calls: SqlCall[]) {
  function sql(strings: TemplateStringsArray | string, ...values: unknown[]) {
    if (typeof strings === "string") {
      calls.push({ strings: [strings], values: values });
      return Promise.resolve(rowsForSql(strings, values));
    }
    const parts = Array.from(strings);
    calls.push({ strings: parts, values: values });
    return Promise.resolve(rowsForSql(parts.join(""), values, parts));
  }
  (sql as { transaction?: (fn: (inner: typeof sql) => unknown) => Promise<unknown> }).transaction = function (fn) {
    return Promise.resolve(fn(sql));
  };
  return sql;
}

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

mock.module(new URL("../lib/db.ts", import.meta.url).href, {
  namedExports: {
    getSql: function () {
      return createWaveSql(sqlCalls);
    },
    parseYearMonth: parseYearMonth,
  },
});

process.env.DATABASE_URL = process.env.DATABASE_URL || "postgres://open-orders-backorders-test";

type Handler = (request: Request) => Promise<Response>;
const handlers: { backorders?: Handler } = {};

before(async function () {
  installReaders();
  const route = await import("./open-orders/backorders/route.ts");
  handlers.backorders = route.GET as Handler;
});

afterEach(function () {
  salesmanRows = [];
  productAccessByTenant = null;
  sqlCalls.length = 0;
  setTenantScopeReadersForTests(null);
  installReaders();
});

after(function () {
  setSessionAuthForTests(null);
  setTenantScopeReadersForTests(null);
});

function requireHandler(): Handler {
  const handler = handlers.backorders;
  if (!handler) throw new Error("handler not loaded: backorders");
  return handler;
}

async function invoke(request: Request) {
  sqlCalls.length = 0;
  const res = await requireHandler()(request);
  return readHandlerResponse(res);
}

test("tag:code writer collision keeps bf:DG and cpg:DG apart", async function () {
  useSession(combinedUser());
  const all = await invoke(routeRequest("/api/open-orders/backorders"));
  assert.equal(all.status, 200, JSON.stringify(all.body));
  const writers = Array.isArray(all.body.writers) ? all.body.writers : [];
  const values = writers
    .map(function (row: { value?: string }) {
      return String(row.value || "");
    })
    .sort();
  assert.ok(values.indexOf("bf:DG") >= 0, JSON.stringify(writers));
  assert.ok(values.indexOf("cpg:DG") >= 0, JSON.stringify(writers));
  const cpgWriter = writers.find(function (row: { value?: string }) {
    return row.value === "cpg:DG";
  });
  const bfWriter = writers.find(function (row: { value?: string }) {
    return row.value === "bf:DG";
  });
  assert.equal(String(cpgWriter && cpgWriter.label), "CPG · DG - Daniel Gray");
  assert.equal(String(bfWriter && bfWriter.label), "BF · DG - Danny Gray");

  const byWriter = Array.isArray(all.body.linesByWriter) ? all.body.linesByWriter : [];
  const cpg = byWriter.find(function (row: { tenant?: string; writer?: string }) {
    return row.tenant === "cpg" && row.writer === "DG";
  });
  const bf = byWriter.find(function (row: { tenant?: string; writer?: string }) {
    return row.tenant === "bf" && row.writer === "DG";
  });
  assert.ok(cpg, JSON.stringify(byWriter));
  assert.ok(bf, JSON.stringify(byWriter));
  assert.equal(String(cpg.name), "DANIEL GRAY");
  assert.equal(String(bf.name), "DANNY GRAY");

  const filtered = await invoke(routeRequest("/api/open-orders/backorders", "writer=bf%3ADG"));
  assert.equal(filtered.status, 200, JSON.stringify(filtered.body));
  const fact = sqlCalls.find(function (call) {
    const text = call.strings.join("");
    return /WITH lines AS/.test(text);
  });
  assert.ok(fact);
  const bound = boundSql(fact!);
  assert.match(bound, /"bf"::text = '' OR TRIM\(h\.tenant_id::text\) = "bf"/);
  assert.match(bound, /LOWER\(COALESCE\(NULLIF\(TRIM\(h\.writer\), ''\), 'Unknown'\)\) = LOWER\("DG"\)/);
  assert.match(bound, /LOWER\(TRIM\(h\.slsman\)\)/);
  assert.doesNotMatch(bound, /LOWER\(TRIM\(d\.slsman\)\)/);
});

test("combined salesman labels stay Code - Name and carry tenant", async function () {
  useSession(combinedUser());
  const res = await invoke(routeRequest("/api/open-orders/backorders"));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const salesmen = Array.isArray(res.body.salesmen) ? res.body.salesmen : [];
  const cpg = salesmen.find(function (row: { tenant?: string; code?: string }) {
    return row.tenant === "cpg" && row.code === "44";
  });
  assert.ok(cpg, JSON.stringify(salesmen));
  assert.equal(String(cpg.name), "MAYES, ELLEN");
  const options = Array.isArray(res.body.salesmanOptions) ? res.body.salesmanOptions : [];
  const opt = options.find(function (row: { value?: string }) {
    return row.value === "cpg:44";
  });
  assert.ok(opt, JSON.stringify(options));
  assert.equal(String(opt.label), "CPG 44 - Ellen Mayes");
  assert.equal(res.body.kpis.zeroPriceLines, 1);
  assert.equal(res.body.kpis.lines, 4);
  assert.equal(res.body.kpis.notOnPoLines, 2);
  assert.equal(res.body.kpis.notOnPoQty, 5);
  assert.equal(res.body.kpis.notOnPoDollars, 80);
});

test("single-tenant omits tenant on identity rows and keeps bare writer", async function () {
  useSession(
    combinedUser({
      tenantSelection: CPG_ID,
      allowedTenantIds: [CPG_ID],
    })
  );
  const res = await invoke(routeRequest("/api/open-orders/backorders", "tenant=cpg"));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const writers = Array.isArray(res.body.writers) ? res.body.writers : [];
  assert.equal(typeof writers[0], "object");
  assert.equal(writers[0].value, "DG");
  assert.equal(writers[0].label, "DG - Daniel Gray");
  assert.equal(writers[0].tenant, undefined);
  const salesmen = Array.isArray(res.body.salesmen) ? res.body.salesmen : [];
  assert.equal(salesmen[0].tenant, undefined);
  const byWriter = Array.isArray(res.body.linesByWriter) ? res.body.linesByWriter : [];
  assert.equal(byWriter[0].tenant, undefined);
});

test("backorder combined API skips a BI-off tenant in scope instead of 403", async function () {
  productAccessByTenant = {};
  productAccessByTenant[CPG_ID] = ["bi", "collections"];
  productAccessByTenant[BF_ID] = ["collections"];
  useSession(combinedUser());
  const res = await invoke(routeRequest("/api/open-orders/backorders"));
  assert.notEqual(res.status, 403, "backorders " + JSON.stringify(res.body));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const notes = Array.isArray(res.body.excludedTenants)
    ? res.body.excludedTenants.map(function (row: { note?: string }) {
        return String(row.note || "");
      })
    : [];
  assert.deepEqual(notes, ["BF excluded: no BI access"]);
  const fact = sqlCalls.find(function (call) {
    const text = call.strings.join("");
    return /WITH lines AS/.test(text);
  });
  assert.ok(fact);
  assert.deepEqual(tagsFromValues(fact!.values), ["cpg"]);
  const salesmen = Array.isArray(res.body.salesmen) ? res.body.salesmen : [];
  assert.equal(salesmen.length, 1, JSON.stringify(salesmen));
  assert.equal(String(salesmen[0].code), "44");
  assert.equal(salesmen[0].tenant, undefined);
  const writers = Array.isArray(res.body.writers) ? res.body.writers : [];
  assert.equal(writers[0].value, "DG");
  assert.equal(writers[0].tenant, undefined);
});
