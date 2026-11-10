/**
 * Ask tools must use the identical gated TenantScope as /api/kpis.
 * CPG / BF / Combined fixtures match Wave 1 Sep KPIs; AR is CPG-only when
 * ?tenant=cpg. Wave 2 AR/AP reads are TenantScope, so combined Ask AR sums CPG+BF.
 */
import assert from "node:assert/strict";
import { after, afterEach, before, mock, test } from "node:test";
import { parseYearMonth } from "./parseYearMonth";
import type { SqlCall } from "./auth/salesmanScopeRouteHarness";
import { suggestAskTools } from "./askEval";
import { PICK_ONE_TENANT } from "./tenantScopeConstants";
import { executiveWindows } from "./years";

const sqlCalls: SqlCall[] = [];

mock.module(new URL("../../auth.ts", import.meta.url).href, {
  namedExports: {
    auth: async function () {
      return mtSession();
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

process.env.DATABASE_URL = process.env.DATABASE_URL || "postgres://ask-scope-route-test";

const CPG_ID = "11111111-1111-1111-1111-111111111111";
const BF_ID = "22222222-2222-2222-2222-222222222222";
const USER_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";

const MEMBERSHIPS = [
  { id: CPG_ID, tag: "cpg", name: "CPG" },
  { id: BF_ID, tag: "bf", name: "BF" },
];

const SEP = {
  cpg: { invoiceCount: 2233, totalRevenue: 1441965.78, totalGp: 324535.68, activeCustomers: 440 },
  bf: { invoiceCount: 1075, totalRevenue: 406866.74, totalGp: 122730.71, activeCustomers: 314 },
  combined: { invoiceCount: 3308, totalRevenue: 1848832.52, totalGp: 447266.39, activeCustomers: 754 },
};

const YTD = {
  cpg: { invoiceCount: 18000, totalRevenue: 13402990.54, totalGp: 2800000, activeCustomers: 600 },
  bf: { invoiceCount: 5000, totalRevenue: 3519634.68, totalGp: 900000, activeCustomers: 400 },
  combined: { invoiceCount: 23000, totalRevenue: 16922625.22, totalGp: 3700000, activeCustomers: 1000 },
};

const AR = {
  cpg: { balance: 412345.67, overdueAmt: 88123.45, invoices: 96, overdueInvoices: 22 },
  bf: { balance: 155000.12, overdueAmt: 32000, invoices: 41, overdueInvoices: 9 },
};

function mtSession() {
  return {
    user: {
      userId: USER_ID,
      username: "mt_cpg_bf",
      isMaster: false,
      forceDemo: false,
      tenantId: CPG_ID,
      tenantCompanyTag: "cpg",
      tenantName: "CPG",
      tenantSelection: "all",
      allowedTenantIds: [CPG_ID, BF_ID],
      allowedTabs: null,
      allowedProducts: ["bi"],
      userType: "tenant_admin",
      slsmanCodes: [],
    },
  };
}

function fixtureKey(values: unknown[]): "cpg" | "bf" | "combined" {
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
  if (tags.length === 1) return tags[0] as "cpg" | "bf";
  return "combined";
}

function hasJan1(values: unknown[]) {
  for (let i = 0; i < values.length; i++) {
    if (String(values[i] || "").indexOf("2026-01-01") === 0) return true;
  }
  return false;
}

function kitchenRow(key: "cpg" | "bf" | "combined", values: unknown[] = []) {
  const monthKpi = SEP[key];
  const ytdKpi = hasJan1(values) ? YTD[key] : monthKpi;
  const kpi = monthKpi;
  const ar =
    key === "combined"
      ? {
          balance: AR.cpg.balance + AR.bf.balance,
          overdueAmt: AR.cpg.overdueAmt + AR.bf.overdueAmt,
          invoices: AR.cpg.invoices + AR.bf.invoices,
          overdueInvoices: AR.cpg.overdueInvoices + AR.bf.overdueInvoices,
        }
      : AR[key];
  const tag = key === "combined" ? "bf" : key;
  return {
    invoice_count: ytdKpi.invoiceCount,
    mdse_amt: ytdKpi.totalRevenue,
    active_customers: ytdKpi.activeCustomers,
    total_gp: ytdKpi.totalGp,
    current_mdse: ytdKpi.totalRevenue,
    current_count: ytdKpi.invoiceCount,
    prev_mdse: 0,
    prev_count: 0,
    prior_period_mdse: 0,
    prior_period_count: 0,
    max_inv_date: "2026-09-30",
    first_inv_date: "2024-01-01",
    month: "2026-09",
    revenue: kpi.totalRevenue,
    invoices: kpi.invoiceCount,
    ytd: ytdKpi.totalRevenue,
    ytd_gp: ytdKpi.totalGp,
    ytd_invoices: ytdKpi.invoiceCount,
    ytd_customers: ytdKpi.activeCustomers,
    mtd: kpi.totalRevenue,
    yesterday: 0,
    this_week: 0,
    last_week: 0,
    lmtd: 0,
    lytd: 0,
    lytd_gp: 0,
    salesman: "ALL",
    total: kpi.totalRevenue,
    count: kpi.invoiceCount,
    avg: kpi.totalRevenue / kpi.invoiceCount,
    tenant_tag: tag,
    prod: "SKU1",
    warehouse: "01",
    oh: 10,
    stock_value: kpi.totalRevenue,
    unit_cost: 5,
    committed: 0,
    on_po: 0,
    inbound: 0,
    outbound: 0,
    avail: 10,
    cust: "CUST1",
    name: "Customer 1",
    category: "Paper",
    state: "WI",
    sales: kpi.totalRevenue,
    previous: 0,
    growth: kpi.totalRevenue,
    growth_pct: null,
    gp: kpi.totalGp,
    gp_pct: 0,
    product: "SKU1",
    description: "Widget",
    product_line: "LINE",
    price_group: "PG",
    vendor: "Acme",
    units: kpi.invoiceCount,
    hits: kpi.invoiceCount,
    kind: "kpi",
    label: "all",
    n: ar.invoices,
    balance: ar.balance,
    disc: 0,
    ar: ar.balance,
    ar_overdue: ar.overdueAmt,
    overdue_invoices: ar.overdueInvoices,
  };
}

function glBals(endBal: number) {
  const row: Record<string, number> = {};
  for (let i = 1; i <= 12; i++) {
    const key = "per" + (i < 10 ? "0" + i : String(i)) + "_end_bal";
    row[key] = endBal;
  }
  return row;
}

function glAccount(tag: string, glNum: string, desc: string, group: string, reports: string, year: string, endBal: number) {
  return Object.assign(
    {
      tenant_id: tag,
      gl_num: glNum,
      gl_desc: desc,
      group_code: group,
      group_desc: group,
      reports: reports,
      fiscal_year: year,
      fiscal01: year + "-01-31",
      suf: "00",
    },
    glBals(endBal)
  );
}

function glRows(key: "cpg" | "bf" | "combined") {
  const tag = key === "combined" ? "cpg" : key;
  const scale = key === "bf" ? 0.3 : 1;
  return [
    glAccount(tag, "11100000", "Cash", "B CASH", "BALANCE SHEET", "2025", 40000 * scale),
    glAccount(tag, "11100000", "Cash", "B CASH", "BALANCE SHEET", "2026", 50000 * scale),
    glAccount(tag, "41000000", "Sales", "REV", "INCOME STATEMENT", "2025", 90000 * scale),
    glAccount(tag, "41000000", "Sales", "REV", "INCOME STATEMENT", "2026", 100000 * scale),
  ];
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
    const key = fixtureKey(values);
    if (/nte_glb|nte_gl_group/i.test(text)) return Promise.resolve(glRows(key));
    if (/GROUP BY/i.test(text) && /slmn_name_full/i.test(text) && / as total/i.test(text)) {
      const amount = hasJan1(values) ? YTD[key].totalRevenue : SEP[key].totalRevenue;
      const count = hasJan1(values) ? YTD[key].invoiceCount : SEP[key].invoiceCount;
      return Promise.resolve([
        {
          tenant_tag: key === "combined" ? "cpg" : key,
          salesman: key === "bf" ? "BF Rep" : "CPG Rep",
          slsman_codes: key === "bf" ? "18" : "14",
          total: amount,
          count: count,
          avg: count ? amount / count : 0,
        },
      ]);
    }
    return Promise.resolve([kitchenRow(key, values)]);
  }
  (sql as { transaction?: (fn: (inner: typeof sql) => unknown) => Promise<unknown> }).transaction = function (fn) {
    return Promise.resolve(fn(sql));
  };
  return sql;
}

function req(path: string, query = "", init?: RequestInit) {
  return new Request("http://local.test" + path + (query ? "?" + query : ""), init);
}

async function readRes(res: Response) {
  const json = await res.json().catch(function () {
    return {};
  });
  return { status: res.status, body: json };
}

function tenantQuery(scope: "cpg" | "bf" | "combined") {
  if (scope === "combined") return "";
  return "tenant=" + scope;
}

const GL_COMBINED_ALIGNMENT_BANNER =
  "Combined GL is aligned to calendar period-end dates. Tenants may close on different fiscal calendars.";

const handlers: {
  kpis?: (request: Request) => Promise<Response>;
  ar?: (request: Request) => Promise<Response>;
  salesScorecard?: (request: Request) => Promise<Response>;
  salespersonScorecard?: (request: Request) => Promise<Response>;
  glOverview?: (request: Request) => Promise<Response>;
  glCashFlow?: (request: Request) => Promise<Response>;
} = {};

let requireApiTenantScope: typeof import("./tenant-scope").requireApiTenantScope;
let setTenantScopeReadersForTests: typeof import("./tenant-scope").setTenantScopeReadersForTests;
let setSessionAuthForTests: typeof import("./auth/sessionTenant").setSessionAuthForTests;
let bindRequestTenantScope: typeof import("./auth/tenantRequestScope").bindRequestTenantScope;
let resetRequestTenantScopeForTests: typeof import("./auth/tenantRequestScope").resetRequestTenantScopeForTests;
let runAskTool: typeof import("./askTools").runAskTool;
type AskContext = import("./askTools").AskContext;

before(async function () {
  const scopeMod = await import("./tenant-scope");
  const sessionMod = await import("./auth/sessionTenant");
  const bindMod = await import("./auth/tenantRequestScope");
  requireApiTenantScope = scopeMod.requireApiTenantScope;
  setTenantScopeReadersForTests = scopeMod.setTenantScopeReadersForTests;
  setSessionAuthForTests = sessionMod.setSessionAuthForTests;
  bindRequestTenantScope = bindMod.bindRequestTenantScope;
  resetRequestTenantScopeForTests = bindMod.resetRequestTenantScopeForTests;
  setTenantScopeReadersForTests({
    memberships: async function () {
      return MEMBERSHIPS.slice();
    },
    salesmanScopes: async function () {
      return [];
    },
    productAccess: async function () {
      return ["bi"];
    },
    scopeReadable: async function () {
      return true;
    },
  });
  setSessionAuthForTests(async function () {
    return mtSession();
  });
  handlers.kpis = (await import("../api/kpis/route.ts")).GET as (request: Request) => Promise<Response>;
  handlers.ar = (await import("../api/ar/open/route.ts")).GET as (request: Request) => Promise<Response>;
  handlers.salesScorecard = (await import("../api/sales-scorecard/route.ts")).GET as (request: Request) => Promise<Response>;
  handlers.salespersonScorecard = (await import("../api/salesperson-scorecard/route.ts")).GET as (
    request: Request
  ) => Promise<Response>;
  handlers.glOverview = (await import("../api/gl/overview/route.ts")).GET as (request: Request) => Promise<Response>;
  handlers.glCashFlow = (await import("../api/gl/cash-flow/route.ts")).GET as (request: Request) => Promise<Response>;
  runAskTool = (await import("./askTools")).runAskTool;
});

afterEach(function () {
  sqlCalls.length = 0;
  if (resetRequestTenantScopeForTests) resetRequestTenantScopeForTests();
});

after(function () {
  if (setTenantScopeReadersForTests) setTenantScopeReadersForTests(null);
  if (setSessionAuthForTests) setSessionAuthForTests(null);
  if (resetRequestTenantScopeForTests) resetRequestTenantScopeForTests();
});

async function gate(scope: "cpg" | "bf" | "combined") {
  const gated = await requireApiTenantScope(req("/api/ask", tenantQuery(scope)));
  assert.equal(gated.ok, true, scope + " gate");
  if (!gated.ok) throw new Error("gate failed");
  bindRequestTenantScope({ scope: gated.scope, tenant: gated.tenant });
  return gated;
}

function askCtx(gated: { scope: import("./tenant-scope").TenantScope }): AskContext {
  return {
    request: req("/api/ask", gated.scope.mode === "single" ? "tenant=" + gated.scope.primary.tag : ""),
    companyTag: gated.scope.mode === "single" ? gated.scope.primary.tag : null,
    tenantScope: gated.scope,
    tenantId: gated.scope.mode === "single" ? gated.scope.primary.id : "",
    year: "2026",
    month: "9",
    salesman: "all",
    branch: "all",
    productLine: "all",
    priceGroup: "all",
  };
}

test("Ask tools reuse the identical gated TenantScope object", async function () {
  const gated = await gate("cpg");
  const inner = await requireApiTenantScope(new Request("http://ask.local/api/kpis"));
  assert.equal(inner.ok, true);
  if (!inner.ok) throw new Error("inner scope failed");
  assert.equal(inner.scope, gated.scope);
  assert.deepEqual(inner.scope.tenantTags, ["cpg"]);
  const outer = await requireApiTenantScope(req("/api/kpis"));
  assert.equal(outer.ok, true);
  if (!outer.ok) throw new Error("outer scope failed");
  assert.notEqual(outer.scope, gated.scope);
  assert.deepEqual(outer.scope.tenantTags, ["bf", "cpg"]);
});

test("mt_cpg_bf Ask invoice_kpis / AR / totals match /api/kpis for CPG, BF, Combined", async function () {
  const scopes: Array<"cpg" | "bf" | "combined"> = ["cpg", "bf", "combined"];
  for (let i = 0; i < scopes.length; i++) {
    const scope = scopes[i];
    resetRequestTenantScopeForTests();
    const monthQ = "year=2026&month=9" + (scope === "combined" ? "" : "&" + tenantQuery(scope));
    const kpis = await readRes(await handlers.kpis!(req("/api/kpis", monthQ)));
    assert.equal(kpis.status, 200, scope + " /api/kpis " + String(kpis.body.error || ""));
    assert.equal(kpis.body.totalRevenue, SEP[scope].totalRevenue, scope + " kpis revenue");
    assert.equal(kpis.body.invoiceCount, SEP[scope].invoiceCount, scope + " kpis count");

    resetRequestTenantScopeForTests();
    const gated = await gate(scope);
    assert.deepEqual(
      gated.scope.tenantTags,
      scope === "combined" ? ["bf", "cpg"] : [scope],
      scope + " tenantTags"
    );
    const ctx = askCtx(gated);

    const invoice = await runAskTool("get_invoice_kpis", ctx, {});
    assert.equal(invoice.ok, true, scope + " get_invoice_kpis " + String(invoice.error || ""));
    assert.equal(invoice.data.totalRevenue, kpis.body.totalRevenue, scope + " invoice_kpis vs kpis $");
    assert.equal(invoice.data.invoiceCount, kpis.body.invoiceCount, scope + " invoice_kpis vs kpis count");

    const exec = await runAskTool("get_executive_overview", ctx, {});
    assert.equal(exec.ok, true, scope + " get_executive_overview " + String(exec.error || ""));
    assert.equal(exec.data.mtd, kpis.body.totalRevenue, scope + " exec mtd vs kpis month window");
    assert.ok(exec.data.mtdStart, scope + " exec mtdStart");
    assert.ok(exec.data.ytdStart, scope + " exec ytdStart");

    const yearQuery = scope === "combined" ? "year=2026" : tenantQuery(scope) + "&year=2026";
    resetRequestTenantScopeForTests();
    const kpisYear = await readRes(await handlers.kpis!(req("/api/kpis", yearQuery)));
    assert.equal(kpisYear.status, 200, scope + " /api/kpis year " + String(kpisYear.body.error || ""));
    resetRequestTenantScopeForTests();
    await gate(scope);
    const execYtd = await runAskTool(
      "get_executive_overview",
      Object.assign({}, askCtx(gated), { month: "all" }),
      {}
    );
    assert.equal(execYtd.ok, true, scope + " exec year-only " + String(execYtd.error || ""));
    assert.equal(execYtd.data.ytd, kpisYear.body.totalRevenue, scope + " exec ytd vs kpis year");

    const sales = await runAskTool("get_sales", ctx, {});
    assert.equal(sales.ok, true, scope + " get_sales " + String(sales.error || ""));
    assert.equal(sales.data.total, kpis.body.totalRevenue, scope + " sales vs kpis");

    const customers = await runAskTool("get_top_customers", ctx, {});
    assert.equal(customers.ok, true, scope + " get_top_customers " + String(customers.error || ""));
    assert.equal(customers.data.total, kpis.body.totalRevenue, scope + " top customers vs kpis");

    const products = await runAskTool("get_top_products", ctx, {});
    assert.equal(products.ok, true, scope + " get_top_products " + String(products.error || ""));
    assert.equal(products.data.total, kpis.body.totalRevenue, scope + " top products vs kpis");

    const ar = await runAskTool("get_ar_ap_summary", ctx, {});
    const salesScore = await runAskTool("get_sales_scorecard", ctx, {});
    const personScore = await runAskTool("get_salesperson_scorecard", ctx, {});
    if (scope === "combined") {
      assert.equal(ar.ok, true, "combined get_ar_ap_summary " + String(ar.error || ""));
      resetRequestTenantScopeForTests();
      const arApi = await readRes(await handlers.ar!(req("/api/ar/open")));
      assert.equal(arApi.status, 200, "combined /api/ar/open " + String(arApi.body.error || ""));
      resetRequestTenantScopeForTests();
      await gate(scope);
      const arAgain = await runAskTool("get_ar_ap_summary", askCtx(gated), {});
      assert.equal(arAgain.data.ar.error, undefined, "combined AR error " + String(arAgain.data.ar && arAgain.data.ar.error));
      assert.equal(arAgain.data.ar.kpis.balance, arApi.body.kpis.balance, "combined AR vs open AR");
      assert.equal(
        arAgain.data.ar.kpis.balance,
        AR.cpg.balance + AR.bf.balance,
        "combined AR fixture"
      );
      assert.equal(salesScore.ok, false, "combined get_sales_scorecard should refuse");
      assert.equal(salesScore.error, PICK_ONE_TENANT, "combined sales scorecard must say Pick one tenant");
      assert.equal(personScore.ok, false, "combined get_salesperson_scorecard should refuse");
      assert.equal(personScore.error, PICK_ONE_TENANT, "combined salesperson scorecard must say Pick one tenant");
    } else {
      assert.equal(ar.ok, true, scope + " get_ar_ap_summary " + String(ar.error || ""));
      resetRequestTenantScopeForTests();
      const arApi = await readRes(await handlers.ar!(req("/api/ar/open", tenantQuery(scope))));
      assert.equal(arApi.status, 200, scope + " /api/ar/open " + String(arApi.body.error || ""));
      resetRequestTenantScopeForTests();
      await gate(scope);
      const arAgain = await runAskTool("get_ar_ap_summary", askCtx(gated), {});
      assert.equal(arAgain.data.ar.error, undefined, scope + " AR error " + String(arAgain.data.ar && arAgain.data.ar.error));
      assert.equal(arAgain.data.ar.kpis.balance, arApi.body.kpis.balance, scope + " AR vs open AR");
      assert.equal(arAgain.data.ar.kpis.balance, AR[scope].balance, scope + " AR fixture");
      assert.equal(salesScore.ok, true, scope + " get_sales_scorecard " + String(salesScore.error || ""));
      if (salesScore.data.sales) {
        assert.equal(
          salesScore.data.gpPct,
          salesScore.data.sales > 0
            ? Math.round((salesScore.data.gp / salesScore.data.sales) * 1000) / 10
            : null,
          scope + " sales scorecard GP%"
        );
      }
      assert.equal(personScore.ok, true, scope + " get_salesperson_scorecard " + String(personScore.error || ""));
      assert.ok(Array.isArray(personScore.data.rows), scope + " salesperson rows");
      if (personScore.data.selected && personScore.data.selected.sales > 0) {
        assert.equal(
          personScore.data.selected.gpPct,
          Math.round((personScore.data.selected.gp / personScore.data.selected.sales) * 1000) / 10,
          scope + " selected GP%"
        );
      }
      resetRequestTenantScopeForTests();
      const scoreApi = await readRes(await handlers.salesScorecard!(req("/api/sales-scorecard", tenantQuery(scope))));
      assert.equal(scoreApi.status, 200, scope + " /api/sales-scorecard " + String(scoreApi.body.error || ""));
      resetRequestTenantScopeForTests();
      await gate(scope);
      const salesAgain = await runAskTool("get_sales_scorecard", askCtx(gated), {});
      assert.equal(salesAgain.data.grade, scoreApi.body.grade, scope + " sales scorecard vs API");
    }

    const gl = await runAskTool("get_gl_overview", ctx, {});
    assert.equal(gl.ok, true, scope + " get_gl_overview " + String(gl.error || ""));
    const cash = await runAskTool("get_gl_cash_flow", ctx, {});
    assert.equal(cash.ok, true, scope + " get_gl_cash_flow " + String(cash.error || ""));
    if (scope === "combined") {
      assert.equal(gl.data.alignmentBanner, GL_COMBINED_ALIGNMENT_BANNER, "combined GL overview banner");
      assert.equal(cash.data.alignmentBanner, GL_COMBINED_ALIGNMENT_BANNER, "combined GL cash-flow banner");
    } else {
      assert.equal(gl.data.alignmentBanner, null, scope + " GL overview has no combined banner");
      assert.equal(cash.data.alignmentBanner, null, scope + " GL cash-flow has no combined banner");
    }

    const inventory = await runAskTool("get_inventory_overview", ctx, {});
    assert.equal(inventory.ok, true, scope + " get_inventory_overview " + String(inventory.error || ""));
    const purchasing = await runAskTool("get_purchasing_overview", ctx, {});
    assert.equal(purchasing.ok, true, scope + " get_purchasing_overview " + String(purchasing.error || ""));
  }
});

test("ask?tenant=cpg invoice_kpis is CPG-only, not combined Sep 1848832.52 / 3308", async function () {
  const gated = await gate("cpg");
  const invoice = await runAskTool("get_invoice_kpis", askCtx(gated), {});
  assert.equal(invoice.ok, true, String(invoice.error || ""));
  assert.equal(invoice.data.totalRevenue, SEP.cpg.totalRevenue);
  assert.equal(invoice.data.invoiceCount, SEP.cpg.invoiceCount);
  assert.notEqual(invoice.data.totalRevenue, SEP.combined.totalRevenue);
  assert.notEqual(invoice.data.invoiceCount, SEP.combined.invoiceCount);
  const ar = await runAskTool("get_ar_ap_summary", askCtx(gated), {});
  assert.equal(ar.ok, true, String(ar.error || ""));
  assert.equal(ar.data.ar.error, undefined, String(ar.data.ar && ar.data.ar.error));
  assert.equal(ar.data.ar.kpis.balance, AR.cpg.balance);
});

test("Ask inner GETs stamp companyTag or inbound ?tenant= even without tenantScope or bind", async function () {
  resetRequestTenantScopeForTests();
  const fromCompany = await runAskTool(
    "get_invoice_kpis",
    {
      request: req("/api/ask"),
      companyTag: "cpg",
      year: "2026",
      month: "9",
      salesman: "all",
      branch: "all",
      productLine: "all",
      priceGroup: "all",
    },
    {}
  );
  assert.equal(fromCompany.ok, true, String(fromCompany.error || ""));
  assert.equal(fromCompany.data.totalRevenue, SEP.cpg.totalRevenue);
  assert.notEqual(fromCompany.data.totalRevenue, SEP.combined.totalRevenue);

  resetRequestTenantScopeForTests();
  const fromInbound = await runAskTool(
    "get_invoice_kpis",
    {
      request: req("/api/ask", "tenant=bf"),
      companyTag: null,
      year: "2026",
      month: "9",
      salesman: "all",
      branch: "all",
      productLine: "all",
      priceGroup: "all",
    },
    {}
  );
  assert.equal(fromInbound.ok, true, String(fromInbound.error || ""));
  assert.equal(fromInbound.data.totalRevenue, SEP.bf.totalRevenue);
});

test("combined bound peek does not override a stamped ?tenant= on ask.local", async function () {
  const combined = await gate("combined");
  const inner = await requireApiTenantScope(new Request("http://ask.local/api/kpis?tenant=cpg"));
  assert.equal(inner.ok, true);
  if (!inner.ok) throw new Error("inner scope failed");
  assert.deepEqual(inner.scope.tenantTags, ["cpg"]);
  assert.notEqual(inner.scope, combined.scope);
});

test("combined sales-scorecard API is Pick one tenant", async function () {
  resetRequestTenantScopeForTests();
  const score = await readRes(await handlers.salesScorecard!(req("/api/sales-scorecard")));
  assert.equal(score.status, 400);
  assert.equal(score.body.error, PICK_ONE_TENANT);
  resetRequestTenantScopeForTests();
  const person = await readRes(await handlers.salespersonScorecard!(req("/api/salesperson-scorecard")));
  assert.equal(person.status, 400);
  assert.equal(person.body.error, PICK_ONE_TENANT);
});

test("unrestricted combined exec MTD/YTD equals CPG+BF and combined /api/kpis", async function () {
  resetRequestTenantScopeForTests();
  const cpgKpis = await readRes(await handlers.kpis!(req("/api/kpis", "year=2026&month=9&tenant=cpg")));
  const bfKpis = await readRes(await handlers.kpis!(req("/api/kpis", "year=2026&month=9&tenant=bf")));
  const combinedKpis = await readRes(await handlers.kpis!(req("/api/kpis", "year=2026&month=9")));
  assert.equal(cpgKpis.status, 200, String(cpgKpis.body.error || ""));
  assert.equal(bfKpis.status, 200, String(bfKpis.body.error || ""));
  assert.equal(combinedKpis.status, 200, String(combinedKpis.body.error || ""));
  const monthSum = SEP.cpg.totalRevenue + SEP.bf.totalRevenue;
  assert.equal(combinedKpis.body.totalRevenue, monthSum);
  assert.equal(cpgKpis.body.totalRevenue + bfKpis.body.totalRevenue, monthSum);

  resetRequestTenantScopeForTests();
  const gatedMonth = await gate("combined");
  const execMonth = await runAskTool("get_executive_overview", askCtx(gatedMonth), {});
  assert.equal(execMonth.ok, true, String(execMonth.error || ""));
  assert.equal(execMonth.data.mtd, monthSum, "combined exec MTD equals CPG+BF");
  assert.equal(execMonth.data.mtd, combinedKpis.body.totalRevenue, "combined exec MTD equals combined /api/kpis");

  const salesMonth = await runAskTool("get_sales", askCtx(gatedMonth), {});
  assert.equal(salesMonth.ok, true, String(salesMonth.error || ""));
  assert.equal(salesMonth.data.total, monthSum, "combined Sales overview total equals CPG+BF");
  assert.ok(Array.isArray(salesMonth.data.rows) && salesMonth.data.rows.length >= 1);
  let rowSum = 0;
  for (let i = 0; i < salesMonth.data.rows.length; i++) {
    rowSum += Number(salesMonth.data.rows[i].amount != null ? salesMonth.data.rows[i].amount : salesMonth.data.rows[i].total) || 0;
  }
  assert.equal(Math.round(rowSum * 100) / 100, salesMonth.data.total);

  resetRequestTenantScopeForTests();
  const cpgYear = await readRes(await handlers.kpis!(req("/api/kpis", "year=2026&tenant=cpg")));
  const bfYear = await readRes(await handlers.kpis!(req("/api/kpis", "year=2026&tenant=bf")));
  const combinedYear = await readRes(await handlers.kpis!(req("/api/kpis", "year=2026")));
  const yearSum = cpgYear.body.totalRevenue + bfYear.body.totalRevenue;
  assert.equal(combinedYear.body.totalRevenue, yearSum);

  resetRequestTenantScopeForTests();
  const gatedYear = await gate("combined");
  const execYear = await runAskTool(
    "get_executive_overview",
    Object.assign({}, askCtx(gatedYear), { month: "all" }),
    {}
  );
  assert.equal(execYear.ok, true, String(execYear.error || ""));
  assert.equal(execYear.data.ytd, yearSum, "combined exec YTD equals CPG+BF");
  assert.equal(execYear.data.ytd, combinedYear.body.totalRevenue, "combined exec YTD equals combined /api/kpis");

  const salesYear = await runAskTool(
    "get_sales",
    Object.assign({}, askCtx(gatedYear), { month: "all" }),
    {}
  );
  assert.equal(salesYear.ok, true, String(salesYear.error || ""));
  assert.equal(salesYear.data.total, yearSum, "combined Sales overview YTD equals CPG+BF");
  assert.equal(salesYear.data.total, combinedYear.body.totalRevenue);
});

test("suggestAskTools sends YTD and MTD questions to exec overview", function () {
  assert.deepEqual(
    suggestAskTools("What are our combined YTD and MTD sales for September 2026 across all my tenants?"),
    ["get_executive_overview"]
  );
});

test("named-month exec YTD is Jan 1 through that month and matches /api/kpis, CPG and combined", async function () {
  const live = executiveWindows(null, null);
  const cases: Array<{ scope: "cpg" | "combined"; month: string; ytdTo: string; mtdStart: string; mtdEnd: string }> = [
    { scope: "cpg", month: "9", ytdTo: "2026-09-30", mtdStart: "2026-09-01", mtdEnd: "2026-09-30" },
    { scope: "combined", month: "9", ytdTo: "2026-09-30", mtdStart: "2026-09-01", mtdEnd: "2026-09-30" },
    {
      scope: "cpg",
      month: String(live.month),
      ytdTo: live.ytdEnd,
      mtdStart: live.mtdStart,
      mtdEnd: live.mtdEnd,
    },
    {
      scope: "combined",
      month: String(live.month),
      ytdTo: live.ytdEnd,
      mtdStart: live.mtdStart,
      mtdEnd: live.mtdEnd,
    },
  ];
  for (let i = 0; i < cases.length; i++) {
    const c = cases[i];
    const tenantQ = c.scope === "combined" ? "" : "tenant=" + c.scope;
    const join = tenantQ ? "&" : "";
    resetRequestTenantScopeForTests();
    const mtdKpis = await readRes(
      await handlers.kpis!(req("/api/kpis", "year=2026&month=" + c.month + join + tenantQ))
    );
    const ytdKpis = await readRes(
      await handlers.kpis!(req("/api/kpis", "from=2026-01-01&to=" + c.ytdTo + join + tenantQ))
    );
    assert.equal(mtdKpis.status, 200, c.scope + " mtd kpis " + String(mtdKpis.body.error || ""));
    assert.equal(ytdKpis.status, 200, c.scope + " ytd kpis " + String(ytdKpis.body.error || ""));
    assert.notEqual(ytdKpis.body.totalRevenue, mtdKpis.body.totalRevenue, c.scope + " month " + c.month + " YTD != MTD");

    resetRequestTenantScopeForTests();
    const gated = await gate(c.scope);
    const exec = await runAskTool(
      "get_executive_overview",
      Object.assign({}, askCtx(gated), { month: c.month }),
      {}
    );
    assert.equal(exec.ok, true, c.scope + " exec " + String(exec.error || ""));
    assert.equal(exec.data.mtdStart, c.mtdStart);
    assert.equal(exec.data.mtdEnd, c.mtdEnd);
    assert.equal(exec.data.ytdStart, "2026-01-01");
    assert.equal(exec.data.ytdEnd, c.ytdTo);
    assert.equal(exec.data.mtd, mtdKpis.body.totalRevenue, c.scope + " exec MTD matches kpis month");
    assert.equal(exec.data.ytd, ytdKpis.body.totalRevenue, c.scope + " exec YTD matches kpis Jan 1 through month");
    assert.notEqual(exec.data.ytd, exec.data.mtd);
  }
});
