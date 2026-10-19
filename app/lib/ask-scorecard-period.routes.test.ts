/**
 * Sales / salesperson scorecard rep rows must use the same period as the total.
 * September rows sum to the September total and differ from YTD.
 */
import assert from "node:assert/strict";
import { after, afterEach, before, mock, test } from "node:test";
import { parseYearMonth } from "./parseYearMonth";
import type { SqlCall } from "./auth/salesmanScopeRouteHarness";
import { overlaySalesmanCode, overlaySalesmanName } from "./demo/overlay";

const sqlCalls: SqlCall[] = [];

const CPG_ID = "11111111-1111-1111-1111-111111111111";

function scorecardSession(forceDemo: boolean) {
  return {
    user: {
      userId: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
      username: forceDemo ? "Demo" : "mt_cpg_bf",
      isMaster: false,
      forceDemo: forceDemo,
      tenantId: CPG_ID,
      tenantCompanyTag: "cpg",
      tenantName: "CPG",
      tenantSelection: CPG_ID,
      allowedTenantIds: [CPG_ID],
      allowedTabs: null,
      allowedProducts: ["bi"],
      userType: "tenant_admin",
      slsmanCodes: [],
    },
  };
}

const sessionBox: { current: ReturnType<typeof scorecardSession> } = { current: scorecardSession(false) };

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
      return createSql();
    },
    parseYearMonth: parseYearMonth,
  },
});

process.env.DATABASE_URL = process.env.DATABASE_URL || "postgres://scorecard-period-test";

const SEP = {
  total: 1441965.78,
  gp: 324535.68,
  invoices: 2233,
  rows: [
    { salesman: "06", name: "NATHAN WEISS", code: "06", sales: 163072.06, gp: 40000, invoices: 260 },
    { salesman: "04", name: "CHAIM KLEIN", code: "04", sales: 124625.28, gp: 30000, invoices: 127 },
    { salesman: "32", name: "LEE", code: "32", sales: 118825.43, gp: 25000, invoices: 159 },
  ],
};
const SEP_REST = SEP.total - SEP.rows[0].sales - SEP.rows[1].sales - SEP.rows[2].sales;

const YTD = {
  total: 13402990.54,
  gp: 3000000,
  invoices: 18000,
  rows: [{ salesman: "06", name: "NATHAN WEISS", code: "06", sales: 1659809.51, gp: 400000, invoices: 2284 }],
};

function windowKind(values: unknown[]) {
  const texts = values.map(function (value) {
    return String(value);
  });
  if (texts.indexOf("2026-01-01") >= 0) return "ytd";
  if (texts.indexOf("2026-09-01") >= 0) return "sep";
  return "other";
}

function createSql() {
  function sql(strings: TemplateStringsArray | string, ...values: unknown[]) {
    const parts = typeof strings === "string" ? [strings] : Array.from(strings);
    sqlCalls.push({ strings: parts, values: values });
    const text = parts.join(" ");
    const kind = windowKind(values);
    const grouped = /GROUP BY/i.test(text) && /slmn_name_full|slsman/i.test(text);
    if (grouped) {
      if (kind === "sep") {
        return Promise.resolve(
          SEP.rows.concat([
            {
              salesman: "Rest",
              name: "Rest",
              code: "98",
              sales: SEP_REST,
              gp: SEP.gp - 40000 - 30000 - 25000,
              invoices: SEP.invoices - 260 - 127 - 159,
            },
          ])
        );
      }
      if (kind === "ytd") {
        return Promise.resolve(
          YTD.rows.concat([
            {
              salesman: "Rest",
              name: "Rest",
              code: "99",
              sales: YTD.total - YTD.rows[0].sales,
              gp: YTD.gp - YTD.rows[0].gp,
              invoices: YTD.invoices - YTD.rows[0].invoices,
            },
          ])
        );
      }
      return Promise.resolve([]);
    }
    if (kind === "sep") {
      return Promise.resolve([
        {
          sales: SEP.total,
          sales_ly: 0,
          gp: SEP.gp,
          gp_ly: 0,
          invoices: SEP.invoices,
          invoices_ly: 0,
          customers: 440,
          customers_ly: 0,
        },
      ]);
    }
    if (kind === "ytd") {
      return Promise.resolve([
        {
          sales: YTD.total,
          sales_ly: 0,
          gp: YTD.gp,
          gp_ly: 0,
          invoices: YTD.invoices,
          invoices_ly: 0,
          customers: 800,
          customers_ly: 0,
        },
      ]);
    }
    return Promise.resolve([{}]);
  }
  (sql as { transaction?: (fn: (inner: typeof sql) => unknown) => Promise<unknown> }).transaction = function (fn) {
    return Promise.resolve(fn(sql));
  };
  return sql;
}

let setTenantScopeReadersForTests: typeof import("./tenant-scope").setTenantScopeReadersForTests;
let setSessionAuthForTests: typeof import("./auth/sessionTenant").setSessionAuthForTests;
let salesScorecard: (request: Request) => Promise<Response>;
let salespersonScorecard: (request: Request) => Promise<Response>;
let runAskTool: typeof import("./askTools").runAskTool;
let bindRequestTenantScope: typeof import("./auth/tenantRequestScope").bindRequestTenantScope;
let resetRequestTenantScopeForTests: typeof import("./auth/tenantRequestScope").resetRequestTenantScopeForTests;
let requireApiTenantScope: typeof import("./tenant-scope").requireApiTenantScope;

before(async function () {
  const scopeMod = await import("./tenant-scope");
  const sessionMod = await import("./auth/sessionTenant");
  const bindMod = await import("./auth/tenantRequestScope");
  setTenantScopeReadersForTests = scopeMod.setTenantScopeReadersForTests;
  requireApiTenantScope = scopeMod.requireApiTenantScope;
  setSessionAuthForTests = sessionMod.setSessionAuthForTests;
  bindRequestTenantScope = bindMod.bindRequestTenantScope;
  resetRequestTenantScopeForTests = bindMod.resetRequestTenantScopeForTests;
  setTenantScopeReadersForTests({
    memberships: async function () {
      return [{ id: CPG_ID, tag: "cpg", name: "CPG" }];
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
  sessionBox.current = scorecardSession(false);
  setSessionAuthForTests(async function () {
    return sessionBox.current;
  });
  salesScorecard = (await import("../api/sales-scorecard/route.ts")).GET as (request: Request) => Promise<Response>;
  salespersonScorecard = (await import("../api/salesperson-scorecard/route.ts")).GET as (
    request: Request
  ) => Promise<Response>;
  runAskTool = (await import("./askTools")).runAskTool;
});

afterEach(function () {
  sessionBox.current = scorecardSession(false);
  if (resetRequestTenantScopeForTests) resetRequestTenantScopeForTests();
});

after(function () {
  if (setTenantScopeReadersForTests) setTenantScopeReadersForTests(null);
  if (setSessionAuthForTests) setSessionAuthForTests(null);
  if (resetRequestTenantScopeForTests) resetRequestTenantScopeForTests();
});

async function readRes(res: Response) {
  return { status: res.status, body: await res.json().catch(function () { return {}; }) };
}

function sumSales(rows: Array<{ sales?: number }>) {
  let total = 0;
  for (let i = 0; i < rows.length; i++) total += Number(rows[i].sales) || 0;
  return Math.round(total * 100) / 100;
}

function rowByCode(rows: Array<{ code?: string; salesman?: string; sales?: number; invoices?: number }>, code: string) {
  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i].code || rows[i].salesman) === code) return rows[i];
  }
  return null;
}

test("sales scorecard September rep rows sum to the September total and differ from YTD", async function () {
  sqlCalls.length = 0;
  const sep = await readRes(await salesScorecard(new Request("http://local.test/api/sales-scorecard?year=2026&month=9&tenant=cpg")));
  assert.equal(sep.status, 200, String(sep.body.error || ""));
  assert.equal(sep.body.metrics.sales.current, SEP.total);
  assert.ok(Array.isArray(sep.body.rows) && sep.body.rows.length > 1);
  assert.equal(sumSales(sep.body.rows), SEP.total);
  const sepSix = rowByCode(sep.body.rows, "06");
  assert.ok(sepSix);
  assert.equal(sepSix!.sales, 163072.06);
  assert.equal(sep.body.ytdStart, "2026-09-01");

  sqlCalls.length = 0;
  const ytd = await readRes(await salesScorecard(new Request("http://local.test/api/sales-scorecard?year=2026&tenant=cpg")));
  assert.equal(ytd.status, 200, String(ytd.body.error || ""));
  assert.equal(ytd.body.metrics.sales.current, YTD.total);
  assert.equal(sumSales(ytd.body.rows), YTD.total);
  const ytdSix = rowByCode(ytd.body.rows, "06");
  assert.ok(ytdSix);
  assert.equal(ytdSix!.sales, 1659809.51);
  assert.notEqual(sepSix!.sales, ytdSix!.sales);
  assert.notEqual(sep.body.metrics.sales.current, ytd.body.metrics.sales.current);
});

test("salesperson scorecard September sales match the period, not calendar YTD", async function () {
  sqlCalls.length = 0;
  const sep = await readRes(
    await salespersonScorecard(new Request("http://local.test/api/salesperson-scorecard?year=2026&month=9&tenant=cpg"))
  );
  assert.equal(sep.status, 200, String(sep.body.error || ""));
  assert.ok(Array.isArray(sep.body.rows) && sep.body.rows.length > 1);
  const sepSix = rowByCode(sep.body.rows, "06");
  assert.ok(sepSix);
  assert.equal(sepSix!.sales, 163072.06);
  assert.equal(sepSix!.invoices, 260);
  assert.equal(sumSales(sep.body.rows), SEP.total);
  assert.equal(sep.body.sales, SEP.total);
  assert.equal(sep.body.periodStart, "2026-09-01");
  assert.equal(sep.body.ytdStart, "2026-09-01");

  sqlCalls.length = 0;
  const ytd = await readRes(
    await salespersonScorecard(new Request("http://local.test/api/salesperson-scorecard?year=2026&tenant=cpg"))
  );
  assert.equal(ytd.status, 200, String(ytd.body.error || ""));
  const ytdSix = rowByCode(ytd.body.rows, "06");
  assert.ok(ytdSix);
  assert.equal(ytdSix!.sales, 1659809.51);
  assert.notEqual(sepSix!.sales, ytdSix!.sales);
});

test("Ask sales and salesperson scorecard tools keep month rows on the same period as the total", async function () {
  resetRequestTenantScopeForTests();
  const gated = await requireApiTenantScope(new Request("http://local.test/api/ask?tenant=cpg"));
  assert.equal(gated.ok, true);
  if (!gated.ok) throw new Error("gate");
  bindRequestTenantScope({ scope: gated.scope, tenant: gated.tenant });
  const ctx = {
    request: new Request("http://local.test/api/ask?tenant=cpg"),
    companyTag: "cpg",
    tenantScope: gated.scope,
    tenantId: CPG_ID,
    year: "2026",
    month: "9",
    salesman: "all",
    branch: "all",
    productLine: "all",
    priceGroup: "all",
  };
  const sales = await runAskTool("get_sales_scorecard", ctx, {});
  assert.equal(sales.ok, true, String(sales.error || ""));
  assert.equal(sales.data.sales, SEP.total);
  assert.equal(sumSales(sales.data.rows), SEP.total);
  assert.equal(rowByCode(sales.data.rows, "06")!.sales, 163072.06);

  const person = await runAskTool("get_salesperson_scorecard", ctx, {});
  assert.equal(person.ok, true, String(person.error || ""));
  assert.equal(rowByCode(person.data.rows, "06")!.sales, 163072.06);
  assert.equal(sumSales(person.data.rows), SEP.total);
  assert.equal(person.data.sales, SEP.total, "Ask salesperson total is the query period sum, not YTD");
  assert.equal(person.data.periodStart, "2026-09-01");
  assert.equal(person.data.periodEnd, "2026-09-30");
});

const REAL_REP_NAMES = ["NATHAN WEISS", "CHAIM KLEIN", "LEE"];

function leakedRealRepName(payload: unknown): string | null {
  const text = JSON.stringify(payload);
  for (let i = 0; i < REAL_REP_NAMES.length; i++) {
    const name = REAL_REP_NAMES[i];
    if (text.indexOf('"' + name + '"') >= 0) return name;
  }
  return null;
}

test("Demo sales scorecard GET and Ask tool hide real rep names", async function () {
  sessionBox.current = scorecardSession(true);
  sqlCalls.length = 0;
  const direct = await readRes(
    await salesScorecard(new Request("http://local.test/api/sales-scorecard?year=2026&month=9&tenant=cpg"))
  );
  assert.equal(direct.status, 200, String(direct.body.error || ""));
  assert.equal(leakedRealRepName(direct.body), null, JSON.stringify(direct.body.rows || []).slice(0, 400));
  assert.ok(Array.isArray(direct.body.rows) && direct.body.rows.length > 0);
  const first = direct.body.rows[0];
  assert.equal(first.name, overlaySalesmanName("06"));
  assert.equal(first.salesman, overlaySalesmanName("06"));
  assert.equal(first.code, overlaySalesmanCode("06"));
  assert.notEqual(first.name, "NATHAN WEISS");
  assert.notEqual(first.code, "06");

  resetRequestTenantScopeForTests();
  const gated = await requireApiTenantScope(new Request("http://local.test/api/ask?tenant=cpg"));
  assert.equal(gated.ok, true);
  if (!gated.ok) throw new Error("gate");
  bindRequestTenantScope({ scope: gated.scope, tenant: gated.tenant });
  const sales = await runAskTool("get_sales_scorecard", {
    request: new Request("http://local.test/api/ask?tenant=cpg"),
    companyTag: "cpg",
    tenantScope: gated.scope,
    tenantId: CPG_ID,
    year: "2026",
    month: "9",
    salesman: "all",
    branch: "all",
    productLine: "all",
    priceGroup: "all",
  }, {});
  assert.equal(sales.ok, true, String(sales.error || ""));
  assert.equal(leakedRealRepName(sales.data), null, JSON.stringify(sales.data && sales.data.rows).slice(0, 400));
  assert.equal(sales.data.rows[0].name, overlaySalesmanName("06"));
  assert.equal(sales.data.rows[0].code, overlaySalesmanCode("06"));
});
