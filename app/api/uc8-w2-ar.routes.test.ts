/**
 * UC8 Wave 2: AR/AP, collections reads, and drills on TenantScope.
 * Real handlers. SQL is mocked; memberships + salesman scope are injected.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, afterEach, before, mock, test } from "node:test";
import { setSessionAuthForTests } from "../lib/auth/sessionTenant";
import { parseYearMonth } from "../lib/parseYearMonth";
import {
  PICK_ONE_TENANT,
  TENANT_NOT_IN_MEMBERSHIPS,
  setTenantScopeReadersForTests,
} from "../lib/tenant-scope";
import { CONVERTED_TENANT_SCOPE_FILES } from "../lib/tenant-scope.lint.test.ts";
import { groupAgingCustomers, normalizeAgingInvoice } from "../lib/collections/aging";
import { uniqueCustomerTenantKeys } from "../lib/collections/overPromise";
import {
  readHandlerResponse,
  routeRequest,
  type SqlCall,
} from "../lib/auth/salesmanScopeRouteHarness";

const CPG_ID = "11111111-1111-1111-1111-111111111111";
const BF_ID = "22222222-2222-2222-2222-222222222222";
const USER_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const CPG = { id: CPG_ID, tag: "cpg", name: "CPG" };
const BF = { id: BF_ID, tag: "bf", name: "BF" };

const AR_FACTS: Record<string, { invoices: number; balance: number }> = {
  cpg: { invoices: 10, balance: 100 },
  bf: { invoices: 5, balance: 50 },
};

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
let salesmanRows: Array<{ userId: string; tenantId: string; userType: "tenant_admin" | "salesman"; slsmanCodes: string[] }> = [];
let catalogSize = 0;
let lateCatalogCust = "";
let catalogRowsOverride: Array<{ tenant_tag?: string; label: string; name: string }> | null = null;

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
    productAccess: async function () {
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

function kpiForTags(tags: string[]) {
  let invoices = 0;
  let balance = 0;
  for (let i = 0; i < tags.length; i++) {
    const fact = AR_FACTS[tags[i]];
    if (!fact) continue;
    invoices += fact.invoices;
    balance += fact.balance;
  }
  return { invoices: invoices, balance: balance };
}

function agingRowsForTags(tags: string[]) {
  const out: Record<string, unknown>[] = [];
  for (let i = 0; i < tags.length; i++) {
    const tag = tags[i];
    const fact = AR_FACTS[tag];
    if (!fact) continue;
    out.push({
      as_of: "2026-09-30",
      invoice_num: tag.toUpperCase() + "-1001",
      inv_date: "2026-08-01",
      due_date: "2026-08-15",
      days_past_due_raw: 40,
      customer_key: "1001",
      customer_name: "Shared Co",
      balance: fact.balance,
      total_amount: fact.balance,
      terms: "N30",
      branch: "DAL",
      salesman: "CT",
      cust_po: "",
      tenant_tag: tag,
    });
  }
  return out;
}

function rowsForSql(sqlText: string, values: unknown[]) {
  const tags = tagsFromValues(values);
  const scoped = tags.length ? tags : [];
  if (/ORDER BY label/.test(sqlText) && /nte_accounting_open_ar/.test(sqlText)) {
    if (catalogRowsOverride) return catalogRowsOverride.slice();
    const n = catalogSize;
    const rows: Record<string, unknown>[] = [];
    for (let i = 0; i < n; i++) {
      const num = String(1000000 + i).padStart(7, "0");
      rows.push({ label: num, name: "Customer " + num });
    }
    if (lateCatalogCust) {
      rows.push({ label: lateCatalogCust, name: "Late Sort Co" });
    }
    return rows;
  }
  if (/kind/.test(sqlText) && /nte_accounting_open_ar|nte_accounting_open_ap|nte_accounting_invoice_paid/.test(sqlText)) {
    const use = scoped.length ? scoped : ["cpg"];
    const kpi = kpiForTags(use);
    const rows: Record<string, unknown>[] = [
      { kind: "kpi", label: "all", n: kpi.invoices, balance: kpi.balance, disc: 0, tenant_tag: null, cust_num: null },
      { kind: "overdue", label: "all", n: 0, balance: 0, disc: 0, tenant_tag: null, cust_num: null },
    ];
    if (/overdue_cust/.test(sqlText) && /nte_accounting_open_ar/.test(sqlText)) {
      if (lateCatalogCust) {
        rows.push({
          kind: "overdue_cust",
          label: "Late Sort Co",
          n: 3,
          balance: 500000,
          disc: 0,
          tenant_tag: "cpg",
          cust_num: lateCatalogCust,
        });
      }
      for (let i = 0; i < use.length; i++) {
        const tag = use[i];
        const fact = AR_FACTS[tag];
        rows.push({
          kind: "overdue_cust",
          label: "Shared Co",
          n: 1,
          balance: fact ? fact.balance : 0,
          disc: 0,
          tenant_tag: tag,
          cust_num: "1001",
        });
      }
    }
    return rows;
  }
  if (/customer_key/.test(sqlText) && /nte_accounting_open_ar/.test(sqlText)) {
    return agingRowsForTags(scoped.length ? scoped : ["cpg"]);
  }
  if (/tenant_tag/.test(sqlText) && /cust_num/.test(sqlText)) {
    const rows: Record<string, unknown>[] = [];
    const use = scoped.length ? scoped : ["cpg"];
    for (let i = 0; i < use.length; i++) {
      rows.push({
        tenant_tag: use[i],
        cust_num: "1001",
        cust_nm: "Shared Co",
        invoice_count: AR_FACTS[use[i]] ? AR_FACTS[use[i]].invoices : 1,
        revenue: AR_FACTS[use[i]] ? AR_FACTS[use[i]].balance : 0,
        gp: 0,
        last_invoice: "2026-09-01",
        invoice_num: "386",
        total_rows: use.length,
        total_balance: kpiForTags(use).balance,
        balance: AR_FACTS[use[i]] ? AR_FACTS[use[i]].balance : 0,
      });
    }
    return rows;
  }
  if (/as paid/.test(sqlText) && /nte_accounting_invoice_paid/.test(sqlText)) {
    const kpi = kpiForTags(scoped.length ? scoped : ["cpg"]);
    return [
      {
        invoices: kpi.invoices,
        paid: kpi.balance,
        discount: 0,
        on_time: kpi.invoices,
        dpo: 4,
        dpo_sum: 4 * kpi.invoices,
        dpo_n: kpi.invoices,
      },
    ];
  }
  if (/row_count/.test(sqlText)) {
    const kpi = kpiForTags(scoped.length ? scoped : ["cpg"]);
    return [{ row_count: kpi.invoices, revenue: kpi.balance, gp: 0 }];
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
    return Promise.resolve(rowsForSql(parts.join(""), values));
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

process.env.DATABASE_URL = process.env.DATABASE_URL || "postgres://uc8-w2-ar-test";

type Handler = (request: Request) => Promise<Response>;

const handlers: {
  arOpen?: Handler;
  arPaid?: Handler;
  apOpen?: Handler;
  apPaid?: Handler;
  aging?: Handler;
  agingInvoices?: Handler;
  drilldown?: Handler;
  chasePause?: Handler;
  letterAssign?: Handler;
  tasksPatch?: Handler;
  kpis?: Handler;
} = {};

before(async function () {
  installReaders();
  const arOpen = await import("./ar/open/route.ts");
  const arPaid = await import("./ar/paid/route.ts");
  const apOpen = await import("./ap/open/route.ts");
  const apPaid = await import("./ap/paid/route.ts");
  const aging = await import("./collections/aging/route.ts");
  const agingInvoices = await import("./collections/aging/invoices/route.ts");
  const drilldown = await import("./drilldown/route.ts");
  const chasePause = await import("./collections/chase-pause/route.ts");
  const letterAssign = await import("./collections/letters/assign/route.ts");
  const tasks = await import("./collections/tasks/route.ts");
  const kpis = await import("./kpis/route.ts");
  handlers.arOpen = arOpen.GET as Handler;
  handlers.arPaid = arPaid.GET as Handler;
  handlers.apOpen = apOpen.GET as Handler;
  handlers.apPaid = apPaid.GET as Handler;
  handlers.aging = aging.GET as Handler;
  handlers.agingInvoices = agingInvoices.GET as Handler;
  handlers.drilldown = drilldown.GET as Handler;
  handlers.chasePause = chasePause.GET as Handler;
  handlers.letterAssign = letterAssign.POST as Handler;
  handlers.tasksPatch = tasks.PATCH as Handler;
  handlers.kpis = kpis.GET as Handler;
});

afterEach(function () {
  salesmanRows = [];
  catalogSize = 0;
  lateCatalogCust = "";
  catalogRowsOverride = null;
  sqlCalls.length = 0;
  setTenantScopeReadersForTests(null);
  installReaders();
});

after(function () {
  setSessionAuthForTests(null);
  setTenantScopeReadersForTests(null);
});

function requireHandler(name: keyof typeof handlers): Handler {
  const handler = handlers[name];
  if (!handler) throw new Error("handler not loaded: " + name);
  return handler;
}

async function invoke(name: keyof typeof handlers, request: Request) {
  sqlCalls.length = 0;
  const res = await requireHandler(name)(request);
  return readHandlerResponse(res);
}

function sqlJoined(): string {
  return sqlCalls
    .map(function (call) {
      return call.strings.join("");
    })
    .join("\n");
}

test("combined AR/AP totals equal the sum of each single-tenant scope", async function () {
  useSession(combinedUser());
  const cpg = await invoke("arOpen", routeRequest("/api/ar/open", "tenant=cpg"));
  const bf = await invoke("arOpen", routeRequest("/api/ar/open", "tenant=bf"));
  const all = await invoke("arOpen", routeRequest("/api/ar/open"));
  assert.equal(cpg.status, 200, "cpg ar-open " + JSON.stringify(cpg.body));
  assert.equal(bf.status, 200, "bf ar-open " + JSON.stringify(bf.body));
  assert.equal(all.status, 200, "combined ar-open " + JSON.stringify(all.body));
  const cpgBal = Number(cpg.body.kpis.balance);
  const bfBal = Number(bf.body.kpis.balance);
  const allBal = Number(all.body.kpis.balance);
  assert.equal(allBal, cpgBal + bfBal);
  assert.equal(Number(all.body.kpis.invoices), Number(cpg.body.kpis.invoices) + Number(bf.body.kpis.invoices));

  const apCpg = await invoke("apOpen", routeRequest("/api/ap/open", "tenant=cpg"));
  const apBf = await invoke("apOpen", routeRequest("/api/ap/open", "tenant=bf"));
  const apAll = await invoke("apOpen", routeRequest("/api/ap/open"));
  assert.equal(apAll.status, 200, "combined ap-open");
  assert.equal(Number(apAll.body.kpis.balance), Number(apCpg.body.kpis.balance) + Number(apBf.body.kpis.balance));

  const paidCpg = await invoke("arPaid", routeRequest("/api/ar/paid", "tenant=cpg"));
  const paidBf = await invoke("arPaid", routeRequest("/api/ar/paid", "tenant=bf"));
  const paidAll = await invoke("arPaid", routeRequest("/api/ar/paid"));
  assert.equal(paidAll.status, 200, "combined ar-paid " + JSON.stringify(paidAll.body));
  assert.equal(paidCpg.status, 200, "cpg ar-paid");
  assert.equal(paidBf.status, 200, "bf ar-paid");
  assert.equal(Number(paidAll.body.kpis.paid), Number(paidCpg.body.kpis.paid) + Number(paidBf.body.kpis.paid));
  assert.equal(Number(paidAll.body.kpis.invoices), Number(paidCpg.body.kpis.invoices) + Number(paidBf.body.kpis.invoices));
  assert.equal(Number(paidAll.body.kpis.discount), Number(paidCpg.body.kpis.discount) + Number(paidBf.body.kpis.discount));

  const apPaidCpg = await invoke("apPaid", routeRequest("/api/ap/paid", "tenant=cpg"));
  const apPaidAll = await invoke("apPaid", routeRequest("/api/ap/paid"));
  assert.ok(apPaidCpg.status < 500);
  assert.ok(apPaidAll.status < 500);
});

test("combined aging buckets equal the sum of each tenant and keep shared cust# as two rows", async function () {
  useSession(combinedUser());
  const cpg = await invoke("aging", routeRequest("/api/collections/aging", "tenant=cpg"));
  const bf = await invoke("aging", routeRequest("/api/collections/aging", "tenant=bf"));
  const all = await invoke("aging", routeRequest("/api/collections/aging"));
  assert.equal(cpg.status, 200, JSON.stringify(cpg.body));
  assert.equal(bf.status, 200, JSON.stringify(bf.body));
  assert.equal(all.status, 200, JSON.stringify(all.body));
  assert.equal(Number(all.body.totals.balance), Number(cpg.body.totals.balance) + Number(bf.body.totals.balance));
  assert.equal(Number(all.body.totals.customerCount), 2);

  const invoices = await invoke("agingInvoices", routeRequest("/api/collections/aging/invoices"));
  assert.equal(invoices.status, 200, JSON.stringify(invoices.body));
  const customers = Array.isArray(invoices.body.customers) ? invoices.body.customers : [];
  const shared = customers.filter(function (row: { id?: string }) {
    return String(row.id) === "1001";
  });
  assert.equal(shared.length, 2);
  const tags = shared.map(function (row: { tenantTag?: string }) {
    return String(row.tenantTag || "");
  }).sort();
  assert.deepEqual(tags, ["bf", "cpg"]);
});

test("invoice drill tenant=bf keeps the shared invoice# on BF only", async function () {
  useSession(combinedUser());
  const all = await invoke(
    "drilldown",
    routeRequest("/api/drilldown", "dash=invoice&metric=customers&invoice=386")
  );
  assert.equal(all.status, 200, JSON.stringify(all.body));
  const allRows = Array.isArray(all.body.rows) ? all.body.rows : [];
  assert.equal(allRows.length, 2);
  const allTags = allRows.map(function (row: { tenant?: string }) {
    return String(row.tenant || "");
  }).sort();
  assert.deepEqual(allTags, ["bf", "cpg"]);

  const res = await invoke(
    "drilldown",
    routeRequest("/api/drilldown", "dash=invoice&metric=customers&invoice=386&tenant=bf")
  );
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const rows = Array.isArray(res.body.rows) ? res.body.rows : [];
  assert.equal(rows.length, 1, JSON.stringify(res.body));
  assert.equal(String(rows[0].custNum || ""), "1001");
  assert.equal(String(rows[0].tenant || ""), "");
  const joined = sqlJoined();
  assert.match(joined, /TRIM\([a-z.]+\.tenant_id::text\) = ANY\(/);
  let sawBf = false;
  let sawCpg = false;
  for (let i = 0; i < sqlCalls.length; i++) {
    const values = sqlCalls[i].values;
    for (let v = 0; v < values.length; v++) {
      if (Array.isArray(values[v]) && values[v].indexOf("bf") >= 0) sawBf = true;
      if (Array.isArray(values[v]) && values[v].indexOf("cpg") >= 0) sawCpg = true;
    }
  }
  assert.equal(sawBf, true, "expected BF tenant tag bound");
  assert.equal(sawCpg, false, "CPG must not be in a tenant=bf drill");
});

test("invoice drill in combined mode exposes a tenant column and two rows for the same cust#", async function () {
  useSession(combinedUser());
  const res = await invoke("drilldown", routeRequest("/api/drilldown", "dash=invoice&metric=customers"));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const cols = Array.isArray(res.body.columns) ? res.body.columns : [];
  assert.equal(
    cols.some(function (col: { key?: string }) {
      return col.key === "tenantLabel";
    }),
    true
  );
  const rows = Array.isArray(res.body.rows) ? res.body.rows : [];
  const shared = rows.filter(function (row: { custNum?: string }) {
    return String(row.custNum) === "1001";
  });
  assert.equal(shared.length, 2);
  const tags = shared.map(function (row: { tenant?: string }) {
    return String(row.tenant || "");
  }).sort();
  assert.deepEqual(tags, ["bf", "cpg"]);
});

test("tamper: foreign or garbage tenant params return 403", async function () {
  useSession(combinedUser());
  const cases = [
    { route: "arOpen" as const, path: "/api/ar/open", query: "tenant=yb" },
    { route: "arOpen" as const, path: "/api/ar/open", query: "tenantId=ws" },
    { route: "apOpen" as const, path: "/api/ap/open", query: "companyTag=afe" },
    { route: "aging" as const, path: "/api/collections/aging", query: "_tenant=garbage" },
    { route: "drilldown" as const, path: "/api/drilldown", query: "dash=invoice&tenant=yb" },
  ];
  for (let i = 0; i < cases.length; i++) {
    const item = cases[i];
    const res = await invoke(item.route, routeRequest(item.path, item.query));
    assert.equal(res.status, 403, item.path + "?" + item.query + " status " + res.status);
    assert.equal(String(res.body.error || ""), TENANT_NOT_IN_MEMBERSHIPS);
  }
});

test("write routes in combined mode return 400 Pick one tenant", async function () {
  useSession(combinedUser());
  const chase = await invoke("chasePause", routeRequest("/api/collections/chase-pause"));
  assert.equal(chase.status, 400, JSON.stringify(chase.body));
  assert.equal(String(chase.body.error || ""), PICK_ONE_TENANT);

  const assign = await invoke(
    "letterAssign",
    routeRequest("/api/collections/letters/assign", "", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ letterTypeId: "reminder", invoiceIds: ["1"] }),
    })
  );
  assert.equal(assign.status, 400, JSON.stringify(assign.body));
  assert.equal(String(assign.body.error || ""), PICK_ONE_TENANT);

  const patch = await invoke(
    "tasksPatch",
    routeRequest("/api/collections/tasks", "", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ taskId: "1001", followUpAt: "2026-10-20" }),
    })
  );
  assert.equal(patch.status, 400, JSON.stringify(patch.body));
  assert.equal(String(patch.body.error || ""), PICK_ONE_TENANT);
});

test("per-tenant salesman scope is bound in combined mode", async function () {
  salesmanRows = [
    { userId: USER_ID, tenantId: CPG_ID, userType: "salesman", slsmanCodes: ["CT"] },
    { userId: USER_ID, tenantId: BF_ID, userType: "tenant_admin", slsmanCodes: [] },
  ];
  useSession(combinedUser({ userType: "salesman", slsmanCodes: ["CT"] }));
  const res = await invoke("arOpen", routeRequest("/api/ar/open"));
  assert.ok(res.status < 500, "ar-open salesman " + res.status);
  const joined = sqlJoined();
  assert.match(joined, /unnest\(/);
  let sawCodes = false;
  let sawEmptyRestrict = false;
  for (let i = 0; i < sqlCalls.length; i++) {
    const values = sqlCalls[i].values;
    for (let v = 0; v < values.length; v++) {
      if (Array.isArray(values[v]) && values[v].indexOf("CT") >= 0) sawCodes = true;
      if (Array.isArray(values[v]) && values[v].indexOf("") >= 0) sawEmptyRestrict = true;
    }
  }
  assert.equal(sawCodes, true, "expected CT salesman codes bound");
  assert.equal(sawEmptyRestrict, true, "expected unrestricted tenant codesCsv empty");

  salesmanRows = [
    { userId: USER_ID, tenantId: CPG_ID, userType: "salesman", slsmanCodes: [] },
    { userId: USER_ID, tenantId: BF_ID, userType: "tenant_admin", slsmanCodes: [] },
  ];
  const empty = await invoke("arOpen", routeRequest("/api/ar/open"));
  assert.ok(empty.status < 500, "ar-open empty salesman");
  let sawRestricted = false;
  for (let i = 0; i < sqlCalls.length; i++) {
    const values = sqlCalls[i].values;
    for (let v = 0; v < values.length; v++) {
      if (Array.isArray(values[v]) && values[v].indexOf(true) >= 0) sawRestricted = true;
    }
  }
  assert.equal(sawRestricted, true, "expected restricted=true for empty CPG salesman list");
});

test("converted Wave 2 SQL never uses a NULL-escape tenant filter", async function () {
  useSession(combinedUser());
  await invoke("arOpen", routeRequest("/api/ar/open"));
  await invoke("aging", routeRequest("/api/collections/aging"));
  await invoke("drilldown", routeRequest("/api/drilldown", "dash=ar-open"));
  const joined = sqlJoined();
  assert.equal(/IS NULL OR[\s\S]{0,80}tenant_id/.test(joined), false);
  assert.match(joined, /TRIM\([a-z.]+\.tenant_id::text\) = ANY\(/);
});

test("groupAgingCustomers keeps CPG and BF cust# 1001 as two labelled rows", function () {
  const grouped = groupAgingCustomers([
    normalizeAgingInvoice({
      invoiceNum: "CPG-1",
      customerKey: "1001",
      customerName: "Shared Co",
      tenantTag: "cpg",
      tenantLabel: "CPG",
      balance: 40,
      daysPastDueRaw: 20,
    }),
    normalizeAgingInvoice({
      invoiceNum: "BF-1",
      customerKey: "1001",
      customerName: "Shared Co",
      tenantTag: "bf",
      tenantLabel: "BF",
      balance: 25,
      daysPastDueRaw: 80,
    }),
  ]);
  assert.equal(grouped.length, 2);
  assert.equal(grouped[0].customerKey, "1001");
  assert.equal(grouped[1].customerKey, "1001");
  const tags = grouped.map(function (row) {
    return row.tenantTag;
  }).sort();
  assert.deepEqual(tags, ["bf", "cpg"]);
});

const W2_SQL_FILES = [
  "app/api/ar/open/route.ts",
  "app/api/ar/paid/route.ts",
  "app/lib/arPaidSlice.ts",
  "app/api/ap/open/route.ts",
  "app/api/ap/paid/route.ts",
  "app/lib/loadApDrilldown.ts",
  "app/lib/loadArDrilldown.ts",
  "app/lib/loadOpenOrderDrilldown.ts",
  "app/lib/loadInvoiceDrilldown.ts",
  "app/lib/openArOverdue.ts",
  "app/lib/collections/loadAging.ts",
  "app/lib/collections/loadOverPromise.ts",
  "app/lib/collections/loadLetterInvoices.ts",
  "app/lib/collections/contextCustomers.ts",
  "app/lib/collections/loadEligibleInvoices.ts",
];

function repoSrc(rel: string): string {
  return readFileSync(new URL("../../" + rel, import.meta.url), "utf8");
}

function nteJoinOnClauses(src: string): string[] {
  const text = src.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\/\/[^\n]*/g, " ");
  const out: string[] = [];
  const re = /\b(?:LEFT|INNER|RIGHT|FULL)?\s*JOIN\s+(?:public\.)?nte_[a-z0-9_]+(?:\s+\w+)?\s+ON\s+/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const start = m.index + m[0].length;
    const rest = text.slice(start);
    const end = rest.search(/\b(?:LEFT|INNER|RIGHT|FULL)?\s*JOIN\b|\bWHERE\b|\bGROUP\s+BY\b|\bORDER\s+BY\b|\bLIMIT\b/);
    out.push((end < 0 ? rest : rest.slice(0, end)).replace(/\s+/g, " ").trim());
  }
  return out;
}

test("Wave 2 files never invent scopeFromCompanyTag and stay on requireApiTenantScope", function () {
  const files = CONVERTED_TENANT_SCOPE_FILES.filter(function (p) {
    return (
      p.indexOf("app/api/ar/") === 0 ||
      p.indexOf("app/api/ap/") === 0 ||
      p.indexOf("app/api/collections/") === 0 ||
      p.indexOf("app/api/drilldown/") === 0 ||
      p.indexOf("app/lib/collections/") === 0 ||
      p.indexOf("app/lib/loadAp") === 0 ||
      p.indexOf("app/lib/loadAr") === 0 ||
      p.indexOf("app/lib/loadOpenOrder") === 0 ||
      p.indexOf("app/lib/loadInvoice") === 0 ||
      p.indexOf("app/lib/openArOverdue") === 0 ||
      p === "app/lib/tenantScopeQuery.ts"
    );
  });
  assert.ok(files.length > 10, "expected Wave 2 converted files");
  for (let i = 0; i < files.length; i++) {
    const src = repoSrc(files[i]);
    assert.equal(src.indexOf("scopeFromCompanyTag"), -1, files[i]);
  }
  const collectors = repoSrc("app/api/collections/collectors/route.ts");
  assert.match(collectors, /scope: scoped\.scope/);
  const ask = repoSrc("app/api/ask/route.ts");
  assert.match(ask, /tenantScope: scope/);
  const loadTasks = repoSrc("app/lib/collections/loadTasks.ts");
  assert.match(loadTasks, /collectionTaskIdCombined/);
});

test("every Wave 2 NTE-to-NTE JOIN matches tenant on the ON clause", function () {
  for (let i = 0; i < W2_SQL_FILES.length; i++) {
    const file = W2_SQL_FILES[i];
    const clauses = nteJoinOnClauses(repoSrc(file));
    for (let j = 0; j < clauses.length; j++) {
      assert.match(
        clauses[j],
        /tenant_id|tenant_tag/,
        file + " join ON missing tenant: " + clauses[j].slice(0, 160)
      );
    }
  }
});

test("overdue_cust groups by tenant_tag + cust_num", function () {
  const src = repoSrc("app/api/ar/open/route.ts");
  assert.match(src, /'overdue_cust'[\s\S]*GROUP BY tenant_tag, cust_num/);
  assert.doesNotMatch(src, /GROUP BY tenant_tag, customer/);
  assert.doesNotMatch(src, /GROUP BY customer, cust_num/);
});

test("AP paid discount and vendor rows are tenant-keyed", function () {
  const paid = repoSrc("app/api/ap/paid/route.ts");
  const drill = repoSrc("app/lib/loadApDrilldown.ts");
  assert.match(paid, /GROUP BY 1, 2/);
  assert.match(paid, /ip\.tenant_tag = TRIM\(pay\.tenant_id::text\)/);
  assert.match(paid, /GROUP BY tenant_tag, vendor/);
  assert.match(drill, /GROUP BY 1, 2/);
  assert.match(drill, /ip\.tenant_tag = TRIM\(pay\.tenant_id::text\)/);
});

test("quote and open-order NTE joins key converted/lines/backorders by tenant and use gp_dollars", function () {
  const src = repoSrc("app/lib/loadOpenOrderDrilldown.ts");
  assert.match(src, /c\.tenant_tag = TRIM\(h\.tenant_id::text\)/);
  assert.match(src, /f\.tenant_tag = TRIM\(d\.tenant_id::text\)/);
  assert.match(src, /bo\.tenant_tag = TRIM\(h\.tenant_id::text\)/);
  assert.match(src, /d\.gp_dollars::text/);
  assert.doesNotMatch(src, /d\.gp::text/);
});

test("contextCustomers caps 2000 rows per tenant_tag", function () {
  const src = repoSrc("app/lib/collections/contextCustomers.ts");
  assert.match(src, /ROW_NUMBER\(\) OVER \(\s*PARTITION BY tenant_tag/);
  assert.match(src, /WHERE rn <= 2000/);
});

test("over-promise filters (tenant, cust) and keeps shared cust# as two keys", function () {
  const load = repoSrc("app/lib/collections/loadOverPromise.ts");
  const letters = repoSrc("app/lib/collections/loadLetterInvoices.ts");
  assert.match(load, /jsonb_to_recordset\(\$\{customerJson\}::jsonb\) AS k\(tag text, cust text\)/);
  assert.match(load, /TRIM\(ar\.tenant_id::text\) = TRIM\(k\.tag\)/);
  assert.doesNotMatch(load, /IS NULL OR[\s\S]{0,80}k\.tag/);
  assert.match(letters, /jsonb_to_recordset\(\$\{invoiceKeyJson\}::jsonb\) AS k\(tag text, invoice text\)/);
  const keys = uniqueCustomerTenantKeys(
    [
      {
        customerId: "1001",
        tenantTag: "cpg",
        amount: 10,
        status: "open",
        followUpAt: "2026-10-20",
      },
      {
        customerId: "1001",
        tenantTag: "bf",
        amount: 12,
        status: "open",
        followUpAt: "2026-10-20",
      },
    ],
    { tenants: [CPG, BF], tenantTags: ["bf", "cpg"] }
  );
  assert.equal(keys.length, 2);
  const tags = keys
    .map(function (row) {
      return row.tag;
    })
    .sort();
  assert.deepEqual(tags, ["bf", "cpg"]);
  assert.equal(keys[0].cust, "1001");
  assert.equal(keys[1].cust, "1001");
});

test("combined ar/paid runs the single-tenant query per tag and binds that tenant's salesman scope", async function () {
  salesmanRows = [
    { userId: USER_ID, tenantId: CPG_ID, userType: "salesman", slsmanCodes: ["CT"] },
    { userId: USER_ID, tenantId: BF_ID, userType: "tenant_admin", slsmanCodes: [] },
  ];
  useSession(combinedUser({ userType: "salesman", slsmanCodes: ["CT"] }));
  const paid = await invoke("arPaid", routeRequest("/api/ar/paid"));
  assert.equal(paid.status, 200, JSON.stringify(paid.body));
  const paidQueries = sqlCalls.filter(function (call) {
    return call.strings.join("").indexOf("nte_accounting_invoice_paid") >= 0;
  });
  assert.ok(paidQueries.length >= 2, "expected per-tenant invoice_paid queries, got " + paidQueries.length);
  const tagSets = paidQueries.map(function (call) {
    return tagsFromValues(call.values);
  });
  for (let i = 0; i < tagSets.length; i++) {
    assert.equal(tagSets[i].length, 1, "combined paid query must bind one tenant: " + JSON.stringify(tagSets[i]));
  }
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < tagSets.length; i++) seen[tagSets[i][0]] = true;
  assert.equal(seen.cpg, true);
  assert.equal(seen.bf, true);
  const cpgCall = paidQueries.find(function (call) {
    return tagsFromValues(call.values)[0] === "cpg";
  });
  assert.ok(cpgCall);
  const cpgBound = (cpgCall!.values || [])
    .map(function (value) {
      return Array.isArray(value) ? value.join(",") : String(value);
    })
    .join("|");
  assert.match(cpgBound, /CT/);
  assert.match(cpgCall!.strings.join(""), /unnest\(/);
});

test("salesman-restricted combined AR KPIs bind unnest on every open_ar / invoice_paid / payments_ar query", async function () {
  salesmanRows = [
    { userId: USER_ID, tenantId: CPG_ID, userType: "salesman", slsmanCodes: ["CT"] },
    { userId: USER_ID, tenantId: BF_ID, userType: "tenant_admin", slsmanCodes: [] },
  ];
  useSession(combinedUser({ userType: "salesman", slsmanCodes: ["CT"] }));
  const arTables = /nte_accounting_open_ar|nte_accounting_invoice_paid|nte_accounting_payments_ar/;
  const open = await invoke("arOpen", routeRequest("/api/ar/open"));
  assert.equal(open.status, 200, JSON.stringify(open.body));
  let openHits = 0;
  for (let i = 0; i < sqlCalls.length; i++) {
    const text = sqlCalls[i].strings.join("");
    if (!arTables.test(text)) continue;
    openHits += 1;
    assert.match(text, /unnest\(/, "ar/open missing unnest: " + text.slice(0, 120));
  }
  assert.ok(openHits > 0, "expected open_ar SQL on ar/open");

  const paid = await invoke("arPaid", routeRequest("/api/ar/paid"));
  assert.ok(paid.status < 500, "ar/paid " + paid.status);
  let paidHits = 0;
  for (let i = 0; i < sqlCalls.length; i++) {
    const text = sqlCalls[i].strings.join("");
    if (!arTables.test(text)) continue;
    paidHits += 1;
    assert.match(text, /unnest\(/, "ar/paid missing unnest: " + text.slice(0, 120));
  }
  assert.ok(paidHits > 0, "expected invoice_paid/payments_ar SQL on ar/paid");

  const staticFiles = ["app/api/ar/open/route.ts", "app/api/ar/paid/route.ts", "app/lib/arPaidSlice.ts", "app/lib/openArOverdue.ts"];
  for (let i = 0; i < staticFiles.length; i++) {
    const src = repoSrc(staticFiles[i]);
    if (src.indexOf("nte_accounting_invoice_paid") >= 0) {
      assert.match(src, /nte_accounting_invoice_paid[\s\S]{0,2500}unnest\(/, staticFiles[i] + " invoice_paid");
    }
    if (src.indexOf("nte_accounting_payments_ar") >= 0) {
      assert.match(src, /nte_accounting_payments_ar[\s\S]{0,2500}unnest\(/, staticFiles[i] + " payments_ar");
    }
    if (src.indexOf("nte_accounting_open_ar") >= 0) {
      assert.match(src, /nte_accounting_open_ar[\s\S]{0,2500}unnest\(/, staticFiles[i] + " open_ar");
    }
  }
  const drill = repoSrc("app/lib/loadArDrilldown.ts");
  assert.match(drill, /nte_accounting_open_ar[\s\S]{0,2500}unnest\(/);
  assert.match(drill, /nte_accounting_invoice_paid[\s\S]{0,2500}unnest\(/);
});

test("S1 task writes use the selected single-tenant scope, not the session tenant", async function () {
  const src = repoSrc("app/api/collections/tasks/route.ts");
  assert.match(src, /tenantId: scoped\.scope\.primary\.id/);
  assert.doesNotMatch(src, /tenantId: scoped\.tenant\.tenantId/);
  useSession(combinedUser());
  const res = await invoke(
    "tasksPatch",
    routeRequest("/api/collections/tasks", "tenant=bf", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ taskId: "cust:1001", followUpAt: "2026-10-20" }),
    })
  );
  assert.ok(res.status < 500, "tasks PATCH " + res.status + " " + JSON.stringify(res.body));
  let wroteBf = false;
  let wroteCpg = false;
  for (let i = 0; i < sqlCalls.length; i++) {
    const text = sqlCalls[i].strings.join("");
    if (text.indexOf("collection_task_follow_ups") < 0) continue;
    if (text.indexOf("INSERT") < 0 && text.indexOf("DELETE") < 0) continue;
    const values = sqlCalls[i].values;
    for (let v = 0; v < values.length; v++) {
      if (values[v] === BF_ID) wroteBf = true;
      if (values[v] === CPG_ID) wroteCpg = true;
    }
  }
  assert.equal(wroteBf, true, "expected follow-up write bound to BF");
  assert.equal(wroteCpg, false, "session CPG must not receive the BF-scoped write");
});

test("CPG salesman-scoped /api/kpis does not emit ddim.slsman", async function () {
  const src = repoSrc("app/api/kpis/route.ts");
  assert.match(src, /nteTenantFrag\("ddim"/);
  assert.doesNotMatch(src, /nteScopeFrag\("ddim"/);
  salesmanRows = [
    { userId: USER_ID, tenantId: CPG_ID, userType: "salesman", slsmanCodes: ["CT"] },
  ];
  useSession(
    combinedUser({
      tenantSelection: CPG_ID,
      allowedTenantIds: [CPG_ID],
      userType: "salesman",
      slsmanCodes: ["CT"],
    })
  );
  const res = await invoke("kpis", routeRequest("/api/kpis", "tenant=cpg&year=2024&month=1"));
  assert.ok(res.status < 500, "kpis salesman " + res.status + " " + JSON.stringify(res.body));
  const sql = sqlJoined();
  assert.doesNotMatch(sql, /ddim\.slsman/);
  assert.match(sql, /ddim\.tenant_id/);
});

test("S2 ar/open keeps salesman unnest and joins header only when salesman scope needs it", async function () {
  const src = repoSrc("app/api/ar/open/route.ts");
  assert.match(src, /h\.invoice_num = NULLIF\(TRIM\(ar\.invoice_num\), ''\)/);
  assert.doesNotMatch(src, /NULLIF\(TRIM\(h\.invoice_num\), ''\) = NULLIF\(TRIM\(ar\.invoice_num\), ''\)/);
  assert.match(src, /joinHeader = shouldJoinInvoiceHForAr\(salesman\) \|\| sm\.needed/);
  assert.match(src, /LEFT JOIN public\.nte_invoice_h h ON \(\$\{joinHeader\}::boolean\)/);
  salesmanRows = [
    { userId: USER_ID, tenantId: CPG_ID, userType: "salesman", slsmanCodes: ["CT"] },
    { userId: USER_ID, tenantId: BF_ID, userType: "tenant_admin", slsmanCodes: [] },
  ];
  useSession(combinedUser({ userType: "salesman", slsmanCodes: ["CT"] }));
  const res = await invoke("arOpen", routeRequest("/api/ar/open"));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const joined = sqlJoined();
  assert.match(joined, /LEFT JOIN public\.nte_invoice_h h ON \(/);
  assert.match(joined, /h\.invoice_num = NULLIF\(TRIM\(ar\.invoice_num\), ''\)/);
  assert.match(joined, /unnest\(/);
});

async function assertBarsRoundTrip(
  openQuery: string,
  drillTenant: string | null
) {
  const open = await invoke("arOpen", routeRequest("/api/ar/open", openQuery));
  assert.equal(open.status, 200, openQuery + " " + JSON.stringify(open.body));
  const bars = Array.isArray(open.body.overdue) ? open.body.overdue : [];
  assert.ok(bars.length > 0, "expected overdue bars for " + openQuery);
  for (let i = 0; i < bars.length; i++) {
    const bar = bars[i];
    assert.equal(String(bar.cust || ""), "1001");
    assert.equal(String(bar.name || ""), "Shared Co");
    assert.notEqual(String(bar.name || ""), "00000001");
    const params = [
      "dash=ar-open",
      "metric=arOverdueAmt",
      "overdue=1",
      "customer=" + encodeURIComponent(String(bar.cust)),
    ];
    const tenant = drillTenant || (bar.tenant ? String(bar.tenant) : "");
    if (tenant) params.push("tenant=" + tenant);
    const drill = await invoke("drilldown", routeRequest("/api/drilldown", params.join("&")));
    assert.equal(drill.status, 200, JSON.stringify(drill.body));
    const totals = drill.body.totals || {};
    assert.equal(Number(totals.rows), Number(bar.count), "drill count " + openQuery);
    assert.equal(Number(totals.revenue), Number(bar.total), "drill total " + openQuery);
    const rows = Array.isArray(drill.body.rows) ? drill.body.rows : [];
    assert.ok(rows.length > 0, "empty drilldown for " + bar.cust);
  }
}

test("overdue bar cust round-trips to a drilldown with the same count and amount", async function () {
  useSession(combinedUser());
  await assertBarsRoundTrip("tenant=cpg", "cpg");
  await assertBarsRoundTrip("tenant=bf", "bf");
  await assertBarsRoundTrip("", null);
});

test("AR Open customer dropdown is not truncated at 400", async function () {
  catalogSize = 450;
  useSession(combinedUser());
  const res = await invoke("arOpen", routeRequest("/api/ar/open"));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const customers = Array.isArray(res.body.customers) ? res.body.customers : [];
  assert.equal(customers.length, 450);
  assert.equal(customers[0], "1000000");
  assert.equal(customers[449], "1000449");
  assert.equal(customers.indexOf("1000399") >= 0, true);
  const src = repoSrc("app/api/ar/open/route.ts");
  assert.doesNotMatch(src, /LIMIT 5000/);
  assert.doesNotMatch(src, /LIMIT 400/);
  assert.doesNotMatch(src, /ORDER BY label\s+LIMIT/);
  let catalogSql = "";
  for (let i = 0; i < sqlCalls.length; i++) {
    const text = sqlCalls[i].strings.join("");
    if (text.indexOf("ORDER BY label") >= 0) catalogSql = text;
  }
  assert.match(catalogSql, /ar_cust/);
  assert.doesNotMatch(catalogSql, /ORDER BY label\s+LIMIT/);
});

test("combined catalog includes the top overdue customer even when it sorts last among 450+", async function () {
  catalogSize = 450;
  lateCatalogCust = "9999999";
  useSession(combinedUser());
  const res = await invoke("arOpen", routeRequest("/api/ar/open"));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const overdue = Array.isArray(res.body.overdue) ? res.body.overdue : [];
  assert.ok(overdue.length > 0, "expected overdue bars");
  assert.equal(String(overdue[0].cust || ""), "9999999");
  assert.equal(Number(overdue[0].total), 500000);
  const customers = Array.isArray(res.body.customers) ? res.body.customers : [];
  assert.equal(customers.length, 451);
  assert.equal(customers.indexOf("9999999") >= 0, true);
  assert.equal(customers.indexOf("1000000") >= 0, true);
  assert.equal(customers.indexOf("1000449") >= 0, true);
  let catalogSql = "";
  for (let i = 0; i < sqlCalls.length; i++) {
    const text = sqlCalls[i].strings.join("");
    if (text.indexOf("ORDER BY label") >= 0) catalogSql = text;
  }
  assert.doesNotMatch(catalogSql, /ORDER BY label\s+LIMIT/);
});

test("combined catalog subtitle never uses an out-of-scope tenant name for a shared cust_num", async function () {
  catalogRowsOverride = [{ tenant_tag: "bf", label: "SHARED1", name: "BF Visible Co" }];
  salesmanRows = [
    { userId: USER_ID, tenantId: BF_ID, userType: "salesman", slsmanCodes: ["18"] },
    { userId: USER_ID, tenantId: CPG_ID, userType: "salesman", slsmanCodes: ["44"] },
  ];
  useSession(combinedUser({ userType: "salesman", slsmanCodes: ["18"] }));
  const res = await invoke("arOpen", routeRequest("/api/ar/open", "customer=SHARED1"));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const customers = Array.isArray(res.body.customers) ? res.body.customers : [];
  assert.equal(customers.length, 1);
  assert.equal(customers[0], "SHARED1");
  assert.equal(res.body.selectedCustomerName, "BF Visible Co");
  assert.notEqual(res.body.selectedCustomerName, "CPG Hidden Co");
  let catalogSql = "";
  for (let i = 0; i < sqlCalls.length; i++) {
    const text = sqlCalls[i].strings.join("");
    if (text.indexOf("ORDER BY label") >= 0) catalogSql = text;
  }
  assert.match(catalogSql, /h\.tenant_id = c\.tenant_tag/);
  assert.doesNotMatch(catalogSql, /h\.tenant_id = ANY\(\$\{tenantTags\}::text\[\]\)\s+AND h\.cust_num = c\.label/);
});

test("combined catalog dual-names a shared cust_num only when both tenants are in scope", async function () {
  catalogRowsOverride = [
    { tenant_tag: "cpg", label: "SHARED1", name: "CPG Co" },
    { tenant_tag: "bf", label: "SHARED1", name: "BF Co" },
  ];
  useSession(combinedUser());
  const res = await invoke("arOpen", routeRequest("/api/ar/open", "customer=SHARED1"));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const customers = Array.isArray(res.body.customers) ? res.body.customers : [];
  assert.equal(customers.length, 1);
  assert.equal(customers[0], "SHARED1");
  assert.equal(res.body.selectedCustomerName, "CPG · CPG Co / BF · BF Co");
});
