/**
 * Route-level salesman lock for MoM snapshots GET + preview GET.
 * Restricted reps must not receive company-wide frozen AR/AP names or totals.
 */
import assert from "node:assert/strict";
import { after, before, mock, test } from "node:test";
import { setSessionAuthForTests } from "../lib/auth/sessionTenant";
import { resetRequestSalesmanScopeForTests } from "../lib/auth/salesmanRequestScope";
import { parseYearMonth } from "../lib/parseYearMonth";
import { setTenantScopeReadersForTests } from "../lib/tenant-scope";
import { currentMonthKey, parseMonthKey } from "../lib/mom/clock";
import { dashboardPayload } from "../lib/mom/payload";
import {
  installOpenAiFallbackFetch,
  readHandlerResponse,
  routeRequest,
  type SqlCall,
} from "../lib/auth/salesmanScopeRouteHarness";

const CPG_ID = "11111111-1111-1111-1111-111111111111";
const BF_ID = "22222222-2222-2222-2222-222222222222";
const USER_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const CPG = { id: CPG_ID, tag: "cpg", name: "CPG" };
const BF = { id: BF_ID, tag: "bf", name: "BF" };

const MOM_LOCKED_REASON = "Not available for your access level";
const MOM_CAPTURE_FORBIDDEN = "Snapshot capture isn't available for your access level";
const FOREIGN_CUSTOMER = "Other Rep Customer";
const OWN_CUSTOMER = "My Book Customer";
const FOREIGN_VENDOR = "Acme Vendor Co";
const COMPANY_AR_BALANCE = 999999;
const COMPANY_AP_BALANCE = 555555;
const OWN_AR_BALANCE = 1200;
const OWN_AR_OVERDUE = 400;

const sessionBox: { current: { user: Record<string, unknown> } | null } = { current: null };
const sqlCalls: SqlCall[] = [];
let emptySnapshots = false;
let momDbPermissionError = false;
let salesmanRows: Array<{
  userId: string;
  tenantId: string;
  userType: "tenant_admin" | "salesman";
  slsmanCodes: string[];
}> = [];

function priorMonthKey(key: string) {
  const parsed = parseMonthKey(key);
  if (!parsed) return "2026-01";
  if (parsed.month === 1) return parsed.year - 1 + "-12";
  return parsed.year + "-" + String(parsed.month - 1).padStart(2, "0");
}

function companyArKpis() {
  return {
    version: 1,
    asOf: null,
    cards: [
      { key: "openBalance", label: "Balance due", value: COMPANY_AR_BALANCE, format: "money", group: "Open AR" },
      { key: "overdueAmt", label: "Overdue $", value: 888888, format: "money", group: "Open AR" },
      { key: "overduePct", label: "% overdue", value: 40, format: "pct", group: "Open AR" },
      { key: "onTimePct", label: "On-time %", value: 91, format: "pct", group: "Paid AR" },
    ],
    highlights: [{ name: FOREIGN_CUSTOMER, value: 888888, format: "money" }],
  };
}

function companyApKpis() {
  return {
    version: 1,
    asOf: null,
    cards: [
      { key: "openBalance", label: "Balance due", value: COMPANY_AP_BALANCE, format: "money", group: "Open AP" },
      { key: "overdueAmt", label: "Overdue $", value: 444444, format: "money", group: "Open AP" },
      { key: "paidAmt", label: "Paid $", value: 333333, format: "money", group: "AP Payments" },
      { key: "dso", label: "DSO", value: 28, format: "count", group: "AP Payments" },
    ],
    highlights: [{ name: FOREIGN_VENDOR, value: 444444, format: "money" }],
  };
}

function snapshotRow(section: "ar" | "ap" | "inventory", monthKey: string, kpis: unknown) {
  return {
    id: "id-" + section + "-" + monthKey,
    section: section,
    month_key: monthKey,
    captured_at: monthKey + "-01T11:00:00.000Z",
    capture_kind: "auto",
    as_of: null,
    kpis: kpis,
    has_preview: true,
    preview_svg:
      '<svg xmlns="http://www.w3.org/2000/svg"><text>' +
      FOREIGN_CUSTOMER +
      " " +
      FOREIGN_VENDOR +
      " " +
      COMPANY_AR_BALANCE +
      " " +
      COMPANY_AP_BALANCE +
      "</text></svg>",
  };
}

function rowsForSql(sqlText: string) {
  if (momDbPermissionError && /mom_snapshots/.test(sqlText)) {
    throw new Error("permission denied for table mom_snapshots");
  }
  if (/SELECT 1 FROM public\.mom_snapshots LIMIT 0/.test(sqlText)) return [];
  if (/SELECT preview_svg/.test(sqlText) && /mom_snapshots/.test(sqlText)) {
    const current = currentMonthKey();
    const row = snapshotRow("ar", current, companyArKpis());
    return [{ preview_svg: row.preview_svg }];
  }
  if (/INSERT INTO public\.mom_snapshots/.test(sqlText)) {
    const current = currentMonthKey();
    return [
      {
        id: "id-inserted-ar-" + current,
        section: "ar",
        month_key: current,
        captured_at: current + "-01T12:00:00.000Z",
        capture_kind: "backfill",
        as_of: null,
        kpis: companyArKpis(),
        has_preview: true,
      },
    ];
  }
  if (/FROM public\.mom_snapshots/.test(sqlText) && /month_key/.test(sqlText)) {
    if (emptySnapshots) return [];
    const current = currentMonthKey();
    const prior = priorMonthKey(current);
    const lastSection = findLastSectionBinding();
    if (lastSection === "ap") {
      return [
        snapshotRow("ap", current, companyApKpis()),
        snapshotRow("ap", prior, companyApKpis()),
      ];
    }
    if (lastSection === "inventory") {
      return [
        snapshotRow("inventory", current, {
          version: 1,
          asOf: "2026-01-01",
          cards: [{ key: "totalValue", label: "Total value", value: COMPANY_AR_BALANCE, format: "money", group: "On hand" }],
          highlights: [{ name: FOREIGN_VENDOR, value: 12000, format: "money" }],
        }),
      ];
    }
    return [snapshotRow("ar", current, companyArKpis()), snapshotRow("ar", prior, companyArKpis())];
  }
  if (/as ar_overdue/.test(sqlText) && /nte_accounting_open_ar/.test(sqlText)) {
    return [
      {
        ar: OWN_AR_BALANCE,
        ar_overdue: OWN_AR_OVERDUE,
        overdue_invoices: 1,
        invoices: 3,
      },
    ];
  }
  if (/kind/.test(sqlText) && /nte_accounting_open_ar/.test(sqlText)) {
    return [
      { kind: "kpi", label: "all", n: 3, balance: OWN_AR_BALANCE, disc: 0, tenant_tag: "cpg", cust_num: null },
      { kind: "overdue", label: "all", n: 1, balance: OWN_AR_OVERDUE, disc: 0, tenant_tag: "cpg", cust_num: null },
      {
        kind: "overdue_cust",
        label: OWN_CUSTOMER,
        n: 1,
        balance: OWN_AR_OVERDUE,
        disc: 0,
        tenant_tag: "cpg",
        cust_num: "1001",
      },
    ];
  }
  if (/nte_accounting_invoice_paid/.test(sqlText) && /as paid/.test(sqlText)) {
    return [{ invoices: 2, paid: 800, discount: 10, on_time: 2, dpo: 12, dpo_sum: 24, dpo_n: 2 }];
  }
  if (/COUNT\(\*\)::numeric as invoices/.test(sqlText) && /nte_accounting_invoice_paid/.test(sqlText)) {
    return [{ invoices: 2, paid: 800, discount: 10, on_time: 2, dpo: 12, dpo_sum: 24, dpo_n: 2 }];
  }
  return [];
}

function findLastSectionBinding() {
  for (let i = sqlCalls.length - 1; i >= 0; i--) {
    const values = sqlCalls[i].values;
    for (let v = 0; v < values.length; v++) {
      const raw = String(values[v] || "").trim();
      if (raw === "ar" || raw === "ap" || raw === "inventory") return raw;
    }
  }
  return "ar";
}

function createMockSql(calls: SqlCall[]) {
  function sql(strings: TemplateStringsArray | string, ...values: unknown[]) {
    if (typeof strings === "string") {
      calls.push({ strings: [strings], values: values });
      return Promise.resolve(rowsForSql(strings));
    }
    const parts = Array.from(strings);
    calls.push({ strings: parts, values: values });
    return Promise.resolve(rowsForSql(parts.join("")));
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
      return createMockSql(sqlCalls);
    },
    parseYearMonth: parseYearMonth,
  },
});

process.env.DATABASE_URL = process.env.DATABASE_URL || "postgres://mom-salesman-lock-test";

const restoreFetch = installOpenAiFallbackFetch();

type Handler = (request: Request) => Promise<Response>;
const handlers: { get?: Handler; post?: Handler; preview?: Handler } = {};

before(async function () {
  const snapshots = await import("./mom/snapshots/route.ts");
  const preview = await import("./mom/snapshots/preview/route.ts");
  handlers.get = snapshots.GET as Handler;
  handlers.post = snapshots.POST as Handler;
  handlers.preview = preview.GET as Handler;
});

after(function () {
  restoreFetch();
  setTenantScopeReadersForTests(null);
  setSessionAuthForTests(null);
});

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
      return ["bi"];
    },
  });
}

function baseUser(partial?: Record<string, unknown>) {
  return {
    userId: USER_ID,
    username: "pat",
    isMaster: false,
    forceDemo: false,
    tenantId: CPG_ID,
    tenantCompanyTag: "cpg",
    tenantName: "CPG",
    tenantSelection: CPG_ID,
    allowedTenantIds: [CPG_ID, BF_ID],
    allowedTabs: null,
    allowedProducts: ["bi"],
    userType: "tenant_admin",
    slsmanCodes: [],
    ...partial,
  };
}

function useRestrictedRep() {
  salesmanRows = [
    { userId: USER_ID, tenantId: CPG_ID, userType: "salesman", slsmanCodes: ["44"] },
    { userId: USER_ID, tenantId: BF_ID, userType: "salesman", slsmanCodes: ["18"] },
  ];
  sessionBox.current = {
    user: baseUser({
      username: "sales_code",
      userType: "salesman",
      slsmanCodes: ["44"],
    }),
  };
  setSessionAuthForTests(async function () {
    return sessionBox.current;
  });
  installReaders();
  resetRequestSalesmanScopeForTests();
  sqlCalls.length = 0;
  emptySnapshots = false;
  momDbPermissionError = false;
}

function useRestrictedRepOnBf() {
  salesmanRows = [
    { userId: USER_ID, tenantId: CPG_ID, userType: "salesman", slsmanCodes: ["44"] },
    { userId: USER_ID, tenantId: BF_ID, userType: "salesman", slsmanCodes: ["18"] },
  ];
  sessionBox.current = {
    user: baseUser({
      username: "sales_code",
      userType: "salesman",
      slsmanCodes: ["18"],
      tenantId: BF_ID,
      tenantCompanyTag: "bf",
      tenantName: "BF",
      tenantSelection: BF_ID,
    }),
  };
  setSessionAuthForTests(async function () {
    return sessionBox.current;
  });
  installReaders();
  resetRequestSalesmanScopeForTests();
  sqlCalls.length = 0;
  emptySnapshots = false;
  momDbPermissionError = false;
}

function useUnrestrictedAdmin() {
  salesmanRows = [];
  sessionBox.current = { user: baseUser({ username: "st_cpg", userType: "tenant_admin" }) };
  setSessionAuthForTests(async function () {
    return sessionBox.current;
  });
  installReaders();
  resetRequestSalesmanScopeForTests();
  sqlCalls.length = 0;
  emptySnapshots = false;
  momDbPermissionError = false;
}

function useTenantAdmin() {
  salesmanRows = [];
  sessionBox.current = {
    user: baseUser({
      username: "tenant_admin",
      userType: "tenant_admin",
      slsmanCodes: [],
    }),
  };
  setSessionAuthForTests(async function () {
    return sessionBox.current;
  });
  installReaders();
  resetRequestSalesmanScopeForTests();
  sqlCalls.length = 0;
  emptySnapshots = false;
  momDbPermissionError = false;
}

async function invoke(handler: Handler | undefined, request: Request) {
  if (!handler) throw new Error("handler not loaded");
  sqlCalls.length = 0;
  const res = await handler(request);
  return readHandlerResponse(res);
}

function leakBody(body: unknown) {
  return JSON.stringify(body);
}

test("restricted salesman AR MoM GET returns only that rep's customers and totals", async function () {
  useRestrictedRep();
  const current = currentMonthKey();
  const res = await invoke(handlers.get, routeRequest("/api/mom/snapshots", "section=ar&month=" + current));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const body = res.body as any;
  const dump = leakBody(body);
  assert.equal(dump.indexOf(FOREIGN_CUSTOMER), -1, "other-rep customer leaked: " + dump.slice(0, 400));
  assert.equal(dump.indexOf(String(COMPANY_AR_BALANCE)), -1, "company AR total leaked");
  assert.ok(dump.indexOf(OWN_CUSTOMER) >= 0, "expected own customer in scoped AR highlights");
  const cards = (body.selected && body.selected.kpis && body.selected.kpis.cards) || [];
  const open = cards.filter(function (row: { key?: string }) {
    return row.key === "openBalance";
  })[0];
  assert.equal(open && open.value, OWN_AR_BALANCE);
  assert.equal(open && open.locked, undefined);
  const highlights = (body.selected && body.selected.kpis && body.selected.kpis.highlights) || [];
  assert.equal(highlights.length, 1);
  assert.equal(highlights[0].name, OWN_CUSTOMER);
  assert.equal(body.access, "rep_scoped");
  assert.equal(body.canBackfill, false);
  if (body.prior) {
    assert.equal(body.prior.kpis.cards[0].value, null);
    assert.equal(body.prior.kpis.highlights.length, 0);
  }
});

test("restricted salesman AP MoM GET locks tiles and omits company numbers", async function () {
  useRestrictedRep();
  const current = currentMonthKey();
  const res = await invoke(handlers.get, routeRequest("/api/mom/snapshots", "section=ap&month=" + current));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const body = res.body as any;
  const dump = leakBody(body);
  assert.equal(dump.indexOf(FOREIGN_VENDOR), -1, "AP vendor leaked");
  assert.equal(dump.indexOf(String(COMPANY_AP_BALANCE)), -1, "company AP total leaked");
  assert.equal(dump.indexOf(FOREIGN_CUSTOMER), -1);
  assert.equal(body.access, "locked");
  assert.equal(body.lockReason, MOM_LOCKED_REASON);
  assert.equal(body.canBackfill, false);
  const cards = (body.selected && body.selected.kpis && body.selected.kpis.cards) || [];
  assert.ok(cards.length > 0, "locked tiles should keep labels");
  for (let i = 0; i < cards.length; i++) {
    assert.equal(cards[i].value, null, cards[i].key);
    assert.equal(cards[i].locked, true);
    assert.equal(cards[i].lockReason, MOM_LOCKED_REASON);
  }
  assert.deepEqual(body.selected.kpis.highlights, []);
});

test("restricted salesman Inventory MoM GET is locked with no company data", async function () {
  useRestrictedRep();
  const res = await invoke(handlers.get, routeRequest("/api/mom/snapshots", "section=inventory"));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const dump = leakBody(res.body);
  assert.equal(dump.indexOf(FOREIGN_VENDOR), -1);
  assert.equal(dump.indexOf(String(COMPANY_AR_BALANCE)), -1);
  assert.equal((res.body as any).access, "locked");
  assert.equal((res.body as any).canBackfill, false);
});

test("unrestricted st_cpg AR MoM GET is unchanged company snapshot", async function () {
  useUnrestrictedAdmin();
  const current = currentMonthKey();
  const res = await invoke(handlers.get, routeRequest("/api/mom/snapshots", "section=ar&month=" + current));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const body = res.body as any;
  assert.equal(body.access, undefined);
  assert.equal(body.lockReason, undefined);
  const dump = leakBody(body);
  assert.ok(dump.indexOf(FOREIGN_CUSTOMER) >= 0);
  assert.ok(dump.indexOf(String(COMPANY_AR_BALANCE)) >= 0);
  const cards = (body.selected && body.selected.kpis && body.selected.kpis.cards) || [];
  const open = cards.filter(function (row: { key?: string }) {
    return row.key === "openBalance";
  })[0];
  assert.equal(open && open.value, COMPANY_AR_BALANCE);
  const expected = dashboardPayload({
    section: "ar",
    snapshots: [
      {
        id: "id-ar-" + current,
        tenantId: CPG_ID,
        section: "ar",
        monthKey: current,
        capturedAt: current + "-01T11:00:00.000Z",
        captureKind: "auto",
        asOf: null,
        kpis: companyArKpis() as any,
        hasPreview: true,
      },
      {
        id: "id-ar-" + priorMonthKey(current),
        tenantId: CPG_ID,
        section: "ar",
        monthKey: priorMonthKey(current),
        capturedAt: priorMonthKey(current) + "-01T11:00:00.000Z",
        captureKind: "auto",
        asOf: null,
        kpis: companyArKpis() as any,
        hasPreview: true,
      },
    ],
    selectedMonth: current,
  });
  assert.deepEqual(body, expected);
});

test("restricted salesman AP preview GET is locked and has no snapshot data", async function () {
  useRestrictedRep();
  const current = currentMonthKey();
  const res = await invoke(
    handlers.preview,
    routeRequest("/api/mom/snapshots/preview", "section=ap&month=" + current)
  );
  assert.equal(res.status, 403);
  const dump = leakBody(res.body);
  assert.equal(dump.indexOf(FOREIGN_VENDOR), -1);
  assert.equal(dump.indexOf(String(COMPANY_AP_BALANCE)), -1);
  assert.equal(dump.indexOf("<svg"), -1);
  assert.equal((res.body as any).locked, true);
  assert.equal((res.body as any).error, MOM_LOCKED_REASON);
});

test("restricted salesman AR preview GET does not return the stored company SVG", async function () {
  useRestrictedRep();
  const current = currentMonthKey();
  const res = await invoke(
    handlers.preview,
    routeRequest("/api/mom/snapshots/preview", "section=ar&month=" + current)
  );
  assert.equal(res.status, 200, String(res.body).slice(0, 200));
  const svg = String(res.body);
  assert.equal(svg.indexOf(FOREIGN_CUSTOMER), -1);
  assert.equal(svg.indexOf(String(COMPANY_AR_BALANCE)), -1);
  assert.ok(svg.indexOf("<svg") === 0);
  assert.ok(svg.indexOf(OWN_CUSTOMER) >= 0 || svg.indexOf("1,200") >= 0 || svg.indexOf("$1") >= 0);
});

test("unrestricted admin AR preview GET still returns the stored snapshot SVG", async function () {
  useUnrestrictedAdmin();
  const current = currentMonthKey();
  const res = await invoke(
    handlers.preview,
    routeRequest("/api/mom/snapshots/preview", "section=ar&month=" + current)
  );
  assert.equal(res.status, 200);
  const svg = String(res.body);
  assert.ok(svg.indexOf(FOREIGN_CUSTOMER) >= 0);
  assert.ok(svg.indexOf(String(COMPANY_AR_BALANCE)) >= 0);
});

function sawMomInsert(calls: SqlCall[]) {
  for (let i = 0; i < calls.length; i++) {
    if (/INSERT INTO public\.mom_snapshots/.test(calls[i].strings.join(""))) return true;
  }
  return false;
}

test("restricted salesman POST capture is 403 and does not write a company snapshot", async function () {
  useRestrictedRep();
  const res = await invoke(
    handlers.post,
    routeRequest("/api/mom/snapshots", "section=ar", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ section: "ar" }),
    })
  );
  assert.equal(res.status, 403);
  const body = res.body as any;
  assert.equal(body.error, MOM_CAPTURE_FORBIDDEN);
  assert.equal(body.locked, true);
  const dump = leakBody(body);
  assert.equal(dump.indexOf(FOREIGN_CUSTOMER), -1);
  assert.equal(dump.indexOf(String(COMPANY_AR_BALANCE)), -1);
  assert.equal(sawMomInsert(sqlCalls), false, "restricted capture must not INSERT mom_snapshots");
});

test("restricted salesman AP POST capture is 403", async function () {
  useRestrictedRep();
  const res = await invoke(
    handlers.post,
    routeRequest("/api/mom/snapshots", "section=ap", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ section: "ap" }),
    })
  );
  assert.equal(res.status, 403);
  assert.equal((res.body as any).error, MOM_CAPTURE_FORBIDDEN);
  assert.equal(sawMomInsert(sqlCalls), false);
});

test("tenant admin POST capture succeeds and dashboard has whole-company data", async function () {
  useTenantAdmin();
  const current = currentMonthKey();
  const res = await invoke(
    handlers.post,
    routeRequest("/api/mom/snapshots", "section=ar", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ section: "ar" }),
    })
  );
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const body = res.body as any;
  assert.equal(body.ok, true);
  assert.ok(body.status === "inserted" || body.status === "exists", String(body.status));
  assert.equal(sawMomInsert(sqlCalls), true, "tenant admin capture must INSERT mom_snapshots");
  const dashboard = body.dashboard;
  assert.ok(dashboard, "expected dashboard in capture response");
  const dump = leakBody(dashboard);
  assert.ok(dump.indexOf(FOREIGN_CUSTOMER) >= 0, "admin capture must keep other-rep customers");
  assert.ok(dump.indexOf(String(COMPANY_AR_BALANCE)) >= 0, "admin capture must keep company AR total");
  const cards = (dashboard.selected && dashboard.selected.kpis && dashboard.selected.kpis.cards) || [];
  const open = cards.filter(function (row: { key?: string }) {
    return row.key === "openBalance";
  })[0];
  assert.equal(open && open.value, COMPANY_AR_BALANCE);
  const highlights = (dashboard.selected && dashboard.selected.kpis && dashboard.selected.kpis.highlights) || [];
  const names = highlights.map(function (row: { name?: string }) {
    return row.name;
  });
  assert.ok(names.indexOf(FOREIGN_CUSTOMER) >= 0);
  assert.equal(dashboard.access, undefined);
  assert.notEqual(dashboard.selectedMonth, undefined);
  assert.equal(dashboard.selectedMonth, current);
});

test("tenant admin AR MoM GET still sees whole-company snapshot data", async function () {
  useTenantAdmin();
  const current = currentMonthKey();
  const res = await invoke(handlers.get, routeRequest("/api/mom/snapshots", "section=ar&month=" + current));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const body = res.body as any;
  const dump = leakBody(body);
  assert.ok(dump.indexOf(FOREIGN_CUSTOMER) >= 0);
  assert.ok(dump.indexOf(String(COMPANY_AR_BALANCE)) >= 0);
  assert.equal(body.access, undefined);
  const cards = (body.selected && body.selected.kpis && body.selected.kpis.cards) || [];
  const open = cards.filter(function (row: { key?: string }) {
    return row.key === "openBalance";
  })[0];
  assert.equal(open && open.value, COMPANY_AR_BALANCE);
});

test("restricted GET with no stored snapshots still hides capture (prod-empty)", async function () {
  useRestrictedRep();
  emptySnapshots = true;
  const res = await invoke(handlers.get, routeRequest("/api/mom/snapshots", "section=ar"));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const body = res.body as any;
  assert.equal(body.canBackfill, false);
  const dump = leakBody(body);
  assert.equal(dump.indexOf(FOREIGN_CUSTOMER), -1);
  assert.equal(dump.indexOf(String(COMPANY_AR_BALANCE)), -1);
});

test("fixture snapshots include other-rep customers so GET must filter or lock them", async function () {
  const ar = companyArKpis();
  const ap = companyApKpis();
  assert.equal(ar.highlights[0].name, FOREIGN_CUSTOMER);
  assert.equal(ar.cards[0].value, COMPANY_AR_BALANCE);
  assert.equal(ap.highlights[0].name, FOREIGN_VENDOR);
  assert.ok(ar.highlights[0].name !== OWN_CUSTOMER);
});

test("restricted salesman on BF (code 18) AR MoM GET is rep-scoped without other-rep customers", async function () {
  useRestrictedRepOnBf();
  const current = currentMonthKey();
  const res = await invoke(handlers.get, routeRequest("/api/mom/snapshots", "section=ar&month=" + current));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const body = res.body as any;
  const dump = leakBody(body);
  assert.equal(dump.indexOf(FOREIGN_CUSTOMER), -1, "other-rep customer leaked on BF");
  assert.equal(dump.indexOf(String(COMPANY_AR_BALANCE)), -1, "company AR total leaked on BF");
  assert.ok(dump.indexOf(OWN_CUSTOMER) >= 0, "expected own customer on BF scoped AR");
  assert.equal(body.access, "rep_scoped");
  assert.equal(body.canBackfill, false);
  const cards = (body.selected && body.selected.kpis && body.selected.kpis.cards) || [];
  const open = cards.filter(function (row: { key?: string }) {
    return row.key === "openBalance";
  })[0];
  assert.equal(open && open.value, OWN_AR_BALANCE);
});

test("restricted salesman on BF (code 18) AP MoM GET is locked with no company data", async function () {
  useRestrictedRepOnBf();
  const current = currentMonthKey();
  const res = await invoke(handlers.get, routeRequest("/api/mom/snapshots", "section=ap&month=" + current));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const body = res.body as any;
  const dump = leakBody(body);
  assert.equal(dump.indexOf(FOREIGN_VENDOR), -1);
  assert.equal(dump.indexOf(String(COMPANY_AP_BALANCE)), -1);
  assert.equal(body.access, "locked");
  assert.equal(body.lockReason, MOM_LOCKED_REASON);
  assert.equal(body.canBackfill, false);
  const cards = (body.selected && body.selected.kpis && body.selected.kpis.cards) || [];
  for (let i = 0; i < cards.length; i++) {
    assert.equal(cards[i].value, null, cards[i].key);
  }
});

test("restricted salesman on MoM DB-error path is locked with no snapshot data", async function () {
  useRestrictedRep();
  momDbPermissionError = true;
  const res = await invoke(handlers.get, routeRequest("/api/mom/snapshots", "section=ap"));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const body = res.body as any;
  assert.ok(body.dbError, "expected dbError on permission-denied mom_snapshots");
  assert.equal(body.access, "locked");
  assert.equal(body.lockReason, MOM_LOCKED_REASON);
  assert.equal(body.canBackfill, false);
  const dump = leakBody(body);
  assert.equal(dump.indexOf(FOREIGN_CUSTOMER), -1);
  assert.equal(dump.indexOf(FOREIGN_VENDOR), -1);
  assert.equal(dump.indexOf(String(COMPANY_AR_BALANCE)), -1);
  assert.equal(dump.indexOf(String(COMPANY_AP_BALANCE)), -1);
  const cards = (body.selected && body.selected.kpis && body.selected.kpis.cards) || [];
  assert.equal(cards.length, 0);
  assert.equal(body.selected, null);
});

function useRestrictedRepCombined() {
  useRestrictedRep();
  if (sessionBox.current && sessionBox.current.user) {
    sessionBox.current.user.tenantSelection = "all";
  }
}

function useRestrictedCpgOnly() {
  salesmanRows = [{ userId: USER_ID, tenantId: CPG_ID, userType: "salesman", slsmanCodes: ["44"] }];
  sessionBox.current = {
    user: baseUser({
      username: "sales_code",
      userType: "salesman",
      slsmanCodes: ["44"],
    }),
  };
  setSessionAuthForTests(async function () {
    return sessionBox.current;
  });
  installReaders();
  resetRequestSalesmanScopeForTests();
  sqlCalls.length = 0;
  emptySnapshots = false;
  momDbPermissionError = false;
}

test("restricted salesman combined AR MoM GET is locked with no company totals", async function () {
  useRestrictedRepCombined();
  const current = currentMonthKey();
  const res = await invoke(handlers.get, routeRequest("/api/mom/snapshots", "section=ar&month=" + current));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const body = res.body as any;
  const dump = leakBody(body);
  assert.equal(dump.indexOf(FOREIGN_CUSTOMER), -1, "combined other-rep customer leaked");
  assert.equal(dump.indexOf(String(COMPANY_AR_BALANCE)), -1, "combined company AR total leaked");
  assert.equal(body.access, "locked");
  assert.equal(body.lockReason, MOM_LOCKED_REASON);
  assert.equal(body.canBackfill, false);
  assert.equal(body.combined, true);
  const cards = (body.selected && body.selected.kpis && body.selected.kpis.cards) || [];
  for (let i = 0; i < cards.length; i++) {
    assert.equal(cards[i].value, null, cards[i].key);
    assert.equal(cards[i].locked, true);
  }
});

test("restricted salesman combined AR preview GET is locked", async function () {
  useRestrictedRepCombined();
  const current = currentMonthKey();
  const res = await invoke(
    handlers.preview,
    routeRequest("/api/mom/snapshots/preview", "section=ar&month=" + current)
  );
  assert.equal(res.status, 403);
  assert.equal((res.body as any).locked, true);
  assert.equal((res.body as any).error, MOM_LOCKED_REASON);
  assert.equal(leakBody(res.body).indexOf("<svg"), -1);
});

test("restricted JWT CPG reading tenant=bf applies BF's salesman lock", async function () {
  useRestrictedRep();
  const current = currentMonthKey();
  const res = await invoke(
    handlers.get,
    routeRequest("/api/mom/snapshots", "section=ar&month=" + current + "&tenant=bf")
  );
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const body = res.body as any;
  const dump = leakBody(body);
  assert.equal(dump.indexOf(FOREIGN_CUSTOMER), -1, "other-rep customer leaked when JWT CPG reads BF");
  assert.equal(dump.indexOf(String(COMPANY_AR_BALANCE)), -1, "company AR total leaked when JWT CPG reads BF");
  assert.ok(dump.indexOf(OWN_CUSTOMER) >= 0, "expected own customer when JWT CPG reads restricted BF");
  assert.equal(body.access, "rep_scoped");
  assert.equal(body.canBackfill, false);
  const cards = (body.selected && body.selected.kpis && body.selected.kpis.cards) || [];
  const open = cards.filter(function (row: { key?: string }) {
    return row.key === "openBalance";
  })[0];
  assert.equal(open && open.value, OWN_AR_BALANCE);
});

test("restricted on CPG only: JWT CPG reading tenant=bf stays company BF snapshot", async function () {
  useRestrictedCpgOnly();
  const current = currentMonthKey();
  const res = await invoke(
    handlers.get,
    routeRequest("/api/mom/snapshots", "section=ar&month=" + current + "&tenant=bf")
  );
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const body = res.body as any;
  assert.equal(body.access, undefined);
  assert.equal(body.lockReason, undefined);
  const dump = leakBody(body);
  assert.ok(dump.indexOf(FOREIGN_CUSTOMER) >= 0);
  assert.ok(dump.indexOf(String(COMPANY_AR_BALANCE)) >= 0);
  const cards = (body.selected && body.selected.kpis && body.selected.kpis.cards) || [];
  const open = cards.filter(function (row: { key?: string }) {
    return row.key === "openBalance";
  })[0];
  assert.equal(open && open.value, COMPANY_AR_BALANCE);
});

test("restricted AR preview GET uses tenant display label, not raw DB name", async function () {
  useRestrictedRep();
  if (sessionBox.current && sessionBox.current.user) {
    sessionBox.current.user.tenantName = "Hermes";
    sessionBox.current.user.tenantCompanyTag = "cpg";
  }
  const current = currentMonthKey();
  const res = await invoke(
    handlers.preview,
    routeRequest("/api/mom/snapshots/preview", "section=ar&month=" + current)
  );
  assert.equal(res.status, 200, String(res.body).slice(0, 200));
  const svg = String(res.body);
  assert.equal(svg.indexOf("Hermes"), -1, "raw tenant DB name leaked into preview");
  assert.ok(svg.indexOf("CPG") >= 0, "expected display label CPG in preview");
});
