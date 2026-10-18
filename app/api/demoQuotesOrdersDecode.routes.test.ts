/**
 * Route-level Demo decode: quotes/orders drills must invert customer aliases
 * through the same customerFilterAlias map as /api/quotes.
 */
import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { parseYearMonth } from "../lib/parseYearMonth";
import { DEMO_UNKNOWN_CUSTOMER, overlayCustomerFilterAlias } from "../lib/demo/overlay";
import { rememberCustomerCandidates, setOverlayCustomerCompanyTag } from "../lib/demo/customerFilterAlias";
import { readHandlerResponse } from "../lib/auth/salesmanScopeRouteHarness";

async function resetCaches() {
  const { resetProductLineCandidateCacheForTests } = await import("../lib/demo/resolveIdentityFilter");
  resetProductLineCandidateCacheForTests();
}

const REAL_CUSTOMER = "PINNACLEELECTRIC";
const REAL_CUST_NUM = "0000189";
const CUSTOMER_PAIRS = [
  { cust_num: "0000101", name: "A A REALE" },
  { cust_num: REAL_CUST_NUM, name: REAL_CUSTOMER },
];

type SqlCall = { strings: string[]; values: unknown[] };
const sqlCalls: SqlCall[] = [];
const sessionBox: { current: { user: Record<string, unknown> } | null } = { current: null };

function baseUser(forceDemo: boolean) {
  return {
    user: {
      userId: forceDemo ? "demo-user" : "admin-user",
      username: forceDemo ? "Demo" : "admin",
      isMaster: false,
      forceDemo: forceDemo,
      tenantId: "11111111-1111-1111-1111-111111111111",
      tenantCompanyTag: "yb",
      tenantName: "Y&B",
      allowedTenantIds: ["11111111-1111-1111-1111-111111111111"],
      allowedTabs: null,
      allowedProducts: ["bi"],
      userType: "tenant_admin",
      slsmanCodes: [],
    },
  };
}

function quoteRows() {
  return [
    {
      quote_num: "Q-100",
      quote_date: "2026-01-15",
      exp_date: "2026-03-15",
      customer: REAL_CUSTOMER,
      cust_num: REAL_CUST_NUM,
      salesman: "CT",
      branch: "1",
      warehouse: "MAIN",
      writer: "LEE",
      shpvia: "WILL CALL",
      status: "Open",
      days_left: 20,
      sales: 9000,
      gp: 1800,
      total_rows: 1,
      total_sales: 9000,
      total_gp: 1800,
    },
  ];
}

function orderRows() {
  return [
    {
      order_num: "SO-200",
      ord_date: "2026-01-16",
      customer: REAL_CUSTOMER,
      cust_num: REAL_CUST_NUM,
      salesman: "CT",
      branch: "1",
      warehouse: "MAIN",
      writer: "LEE",
      shpvia: "WILL CALL",
      state: "NY",
      status: "Shippable",
      age_bucket: "0-30",
      sales: 4500,
      order_amt: 4600,
      gp: 900,
      total_rows: 1,
      total_sales: 4500,
      total_gp: 900,
    },
  ];
}

function boundNeedle(values: unknown[], needles: string[]) {
  for (let i = 0; i < values.length; i++) {
    const raw = String(values[i] == null ? "" : values[i]).trim();
    if (needles.indexOf(raw) >= 0) return raw;
  }
  return "";
}

function rowsForSql(sqlText: string, values: unknown[]) {
  if (/SELECT DISTINCT/i.test(sqlText) && /as cust_num/i.test(sqlText) && /as name/i.test(sqlText)) {
    return CUSTOMER_PAIRS.slice();
  }
  if (/SELECT DISTINCT/i.test(sqlText) && /as label/i.test(sqlText)) {
    return CUSTOMER_PAIRS.map(function (p) {
      return { label: p.name };
    });
  }
  const bound = boundNeedle(values, [REAL_CUST_NUM, REAL_CUSTOMER, DEMO_UNKNOWN_CUSTOMER]);
  if (bound === DEMO_UNKNOWN_CUSTOMER) return [];
  const hit = !bound || bound === REAL_CUST_NUM || bound === REAL_CUSTOMER;
  if (!hit) return [];
  if (/nte_quotes_h/i.test(sqlText) && /as quote_num/i.test(sqlText)) return quoteRows();
  if (/nte_so_h/i.test(sqlText) && /as order_num/i.test(sqlText)) return orderRows();
  return [];
}

function createSql() {
  function sql(strings: TemplateStringsArray | string, ...values: unknown[]) {
    const parts = typeof strings === "string" ? [strings] : Array.from(strings);
    sqlCalls.push({ strings: parts, values: values });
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
      return createSql();
    },
    parseYearMonth: parseYearMonth,
  },
});

process.env.DATABASE_URL = process.env.DATABASE_URL || "postgres://demo-quotes-orders-decode-test";

type Handler = (request: Request) => Promise<Response>;
const handlers: { drilldown?: Handler } = {};

before(async function () {
  const drilldown = await import("./drilldown/route.ts");
  handlers.drilldown = drilldown.GET as Handler;
});

afterEach(async function () {
  sqlCalls.length = 0;
  sessionBox.current = null;
  await resetCaches();
});

function req(query: string) {
  return new Request("http://local.test/api/drilldown" + (query.charAt(0) === "?" ? query : "?" + query));
}

function customerAlias() {
  setOverlayCustomerCompanyTag("yb");
  rememberCustomerCandidates(
    "yb",
    CUSTOMER_PAIRS.map(function (p) {
      return { custNum: p.cust_num, name: p.name };
    })
  );
  return overlayCustomerFilterAlias(REAL_CUST_NUM);
}

function sqlHasValue(needle: string) {
  for (let i = 0; i < sqlCalls.length; i++) {
    const values = sqlCalls[i].values;
    for (let j = 0; j < values.length; j++) {
      if (String(values[j] == null ? "" : values[j]) === needle) return true;
    }
  }
  return false;
}

function collectStrings(value: unknown, out: string[] = []): string[] {
  if (value == null) return out;
  if (typeof value === "string") {
    out.push(value);
    return out;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) collectStrings(value[i], out);
    return out;
  }
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj);
    for (let i = 0; i < keys.length; i++) collectStrings(obj[keys[i]], out);
  }
  return out;
}

async function adminThenDemo(dash: "quotes" | "orders", demoCustomer: string) {
  sessionBox.current = baseUser(false);
  const admin = await readHandlerResponse(
    await handlers.drilldown!(req("dash=" + dash + "&customer=" + encodeURIComponent(REAL_CUST_NUM)))
  );
  sqlCalls.length = 0;
  await resetCaches();
  sessionBox.current = baseUser(true);
  const demo = await readHandlerResponse(
    await handlers.drilldown!(req("dash=" + dash + "&customer=" + encodeURIComponent(demoCustomer)))
  );
  return { admin: admin, demo: demo };
}

function assertNoRealNames(body: unknown, label: string) {
  const blob = collectStrings(body).join("\n");
  assert.equal(blob.indexOf(REAL_CUSTOMER), -1, label + " leaked " + REAL_CUSTOMER);
  assert.equal(blob.indexOf("A A REALE"), -1, label + " leaked A A REALE");
}

const DASHES: Array<"quotes" | "orders"> = ["quotes", "orders"];

for (let i = 0; i < DASHES.length; i++) {
  const dash = DASHES[i];
  test("Demo " + dash + " drill alias returns the same rows/totals as non-Demo with the real code", async function () {
    const alias = customerAlias();
    const pair = await adminThenDemo(dash, alias);
    assert.equal(pair.admin.status, 200, JSON.stringify(pair.admin.body && pair.admin.body.error));
    assert.equal(pair.demo.status, 200, JSON.stringify(pair.demo.body && pair.demo.body.error));
    assert.equal(pair.admin.body.totals.rows, 1);
    assert.equal(pair.demo.body.totals.rows, pair.admin.body.totals.rows);
    assert.equal(pair.demo.body.totals.revenue, pair.admin.body.totals.revenue);
    assert.equal(pair.demo.body.totals.gp, pair.admin.body.totals.gp);
    assert.equal((pair.demo.body.rows || []).length, (pair.admin.body.rows || []).length);
    assert.equal(sqlHasValue(REAL_CUST_NUM), true, dash + " inverted to cust_num");
    assert.equal(sqlHasValue(alias), false);
    assertNoRealNames(pair.demo.body, dash);
  });

  test("Demo " + dash + " drill with a real customer name returns 0 rows", async function () {
    sessionBox.current = baseUser(true);
    const demo = await readHandlerResponse(
      await handlers.drilldown!(req("dash=" + dash + "&customer=" + encodeURIComponent(REAL_CUSTOMER)))
    );
    assert.equal(demo.status, 200, JSON.stringify(demo.body && demo.body.error));
    assert.equal(demo.body.totals.rows, 0);
    assert.equal((demo.body.rows || []).length, 0);
    assert.equal(sqlHasValue(DEMO_UNKNOWN_CUSTOMER), true);
    assert.equal(sqlHasValue(REAL_CUSTOMER), false);
    assertNoRealNames(demo.body, dash + " real-name");
  });

  test("non-Demo " + dash + " drill keeps the warehouse customer code", async function () {
    sessionBox.current = baseUser(false);
    const admin = await readHandlerResponse(
      await handlers.drilldown!(req("dash=" + dash + "&customer=" + encodeURIComponent(REAL_CUST_NUM)))
    );
    assert.equal(admin.status, 200, JSON.stringify(admin.body && admin.body.error));
    assert.equal(admin.body.totals.rows, 1);
    assert.equal((admin.body.rows || []).length, 1);
    assert.equal(admin.body.rows[0].custNum, REAL_CUST_NUM);
    assert.equal(admin.body.rows[0].customer, REAL_CUSTOMER);
    assert.equal(sqlHasValue(REAL_CUST_NUM), true);
    assert.equal(sqlHasValue(DEMO_UNKNOWN_CUSTOMER), false);
  });
}
