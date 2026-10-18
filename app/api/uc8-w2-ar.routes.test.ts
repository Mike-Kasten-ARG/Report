/**
 * UC8 Wave 2: AR/AP, collections reads, and drills on TenantScope.
 * Real handlers. SQL is mocked; memberships + salesman scope are injected.
 */
import assert from "node:assert/strict";
import { after, afterEach, before, mock, test } from "node:test";
import { setSessionAuthForTests } from "../lib/auth/sessionTenant";
import { parseYearMonth } from "../lib/parseYearMonth";
import {
  PICK_ONE_TENANT,
  TENANT_NOT_IN_MEMBERSHIPS,
  setTenantScopeReadersForTests,
} from "../lib/tenant-scope";
import { groupAgingCustomers, normalizeAgingInvoice } from "../lib/collections/aging";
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
  if (/kind/.test(sqlText) && /nte_accounting_open_ar|nte_accounting_open_ap|nte_accounting_invoice_paid/.test(sqlText)) {
    const kpi = kpiForTags(scoped.length ? scoped : ["cpg"]);
    return [
      { kind: "kpi", label: "all", n: kpi.invoices, balance: kpi.balance, disc: 0, tenant_tag: null },
      { kind: "overdue", label: "all", n: 0, balance: 0, disc: 0, tenant_tag: null },
    ];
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
        invoice_num: use[i].toUpperCase() + "-1",
        total_rows: use.length,
        total_balance: kpiForTags(use).balance,
        balance: AR_FACTS[use[i]] ? AR_FACTS[use[i]].balance : 0,
      });
    }
    return rows;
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
});

afterEach(function () {
  salesmanRows = [];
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
  assert.equal(paidAll.status, 200, "combined ar-paid");
  assert.equal(Number(paidAll.body.kpis.balance ?? paidAll.body.kpis.paid ?? 0) >= 0, true);
  assert.ok(paidCpg.status < 500 && paidBf.status < 500);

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

test("invoice drill in combined mode exposes a tenant column and two rows for the same cust#", async function () {
  useSession(combinedUser());
  const res = await invoke("drilldown", routeRequest("/api/drilldown", "dash=invoice&metric=customers"));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const cols = Array.isArray(res.body.columns) ? res.body.columns : [];
  assert.equal(
    cols.some(function (col: { key?: string }) {
      return col.key === "tenant";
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
