/**
 * Empty-result Demo leak scan: decoded warehouse names must not appear in
 * subtitle / title / brief / follow-ups / export filenames when the filtered
 * entity has no rows. Overlay cannot harvest names from an empty payload.
 */
import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { parseYearMonth } from "../lib/parseYearMonth";
import { overlayCustomerFilterAlias, overlayVendorAlias } from "../lib/demo/overlay";
import { overlayProductLineAlias } from "../lib/demo/productLineAlias";
import { collectSkuPrefixes, overlaySkuAlias } from "../lib/demo/skuAlias";
import { readHandlerResponse } from "../lib/auth/salesmanScopeRouteHarness";

async function resetCaches() {
  const { resetProductLineCandidateCacheForTests } = await import("../lib/demo/resolveIdentityFilter");
  resetProductLineCandidateCacheForTests();
}

const REAL_VENDOR = "ALL STAR LIGHTING";
const REAL_CUSTOMER = "PINNACLEELECTRIC";
const REAL_CUST_NUM = "0000189";
const REAL_LINE = "AMAZON";
const REAL_GROUP = "APELIO";
const REAL_SKU = "STELPRO-100";
const PRODUCT_LINES = [REAL_LINE, "3M", "ABB"];
const PRICE_GROUPS = [REAL_GROUP];
const SKU_PRODS = [REAL_SKU, "3M-1700-3/4X60FT"];
const SKU_PREFIXES = collectSkuPrefixes(SKU_PRODS, PRODUCT_LINES);
const REAL_NAMES = [REAL_VENDOR, REAL_CUSTOMER, REAL_LINE, REAL_GROUP, "STELPRO", "3M"];

type SqlCall = { strings: string[]; values: unknown[] };
const sqlCalls: SqlCall[] = [];
const sessionBox: { current: { user: Record<string, unknown> } | null } = { current: null };

function demoSession() {
  return {
    user: {
      userId: "demo-user",
      username: "Demo",
      isMaster: false,
      forceDemo: true,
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

function rowsForSql(sqlText: string) {
  if (/slmn_name_full/i.test(sqlText) && /as (value|name|slsman)/i.test(sqlText)) {
    return [{ slsman: "CT", name: "CHAIM KLEIN", value: "CT", label: "CHAIM KLEIN" }];
  }
  if (/SELECT DISTINCT/i.test(sqlText) && /PROD\.LINE/i.test(sqlText) && !/PRICE\.GROUP/i.test(sqlText)) {
    return PRODUCT_LINES.map(function (label) {
      return { label: label };
    });
  }
  if (/SELECT DISTINCT/i.test(sqlText) && /PRICE\.GROUP/i.test(sqlText)) {
    return PRICE_GROUPS.map(function (label) {
      return { label: label };
    });
  }
  if (
    /SELECT DISTINCT/i.test(sqlText) &&
    /as label/i.test(sqlText) &&
    /d\."PROD"/i.test(sqlText) &&
    !/PROD\.LINE/i.test(sqlText) &&
    !/MAIN\.VNAME/i.test(sqlText)
  ) {
    return SKU_PRODS.map(function (label) {
      return { label: label };
    });
  }
  if (/SELECT DISTINCT/i.test(sqlText) && /as cust_num/i.test(sqlText)) {
    return [{ cust_num: REAL_CUST_NUM, name: REAL_CUSTOMER }];
  }
  if (/SELECT DISTINCT/i.test(sqlText) && /as label/i.test(sqlText)) {
    if (/nte_accounting_open_ap|nte_accounting_payments_ap|MAIN\.VNAME|PRIMARY\.VENDOR|vname/i.test(sqlText)) {
      return [{ label: REAL_VENDOR }];
    }
    if (/nte_accounting_open_ar|nte_quotes|cust_nm|shipto/i.test(sqlText)) {
      return [{ label: REAL_CUSTOMER }];
    }
    return [{ label: REAL_VENDOR }];
  }
  return [];
}

function createSql() {
  function sql(strings: TemplateStringsArray | string, ...values: unknown[]) {
    const parts = typeof strings === "string" ? [strings] : Array.from(strings);
    sqlCalls.push({ strings: parts, values: values });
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
      return createSql();
    },
    parseYearMonth: parseYearMonth,
  },
});

process.env.DATABASE_URL = process.env.DATABASE_URL || "postgres://demo-empty-filter-text-route-test";

type Handler = (request: Request) => Promise<Response>;
const handlers: {
  drilldown?: Handler;
  exportCsv?: Handler;
  vendor360?: Handler;
  customer360?: Handler;
  productLine360?: Handler;
  product360?: Handler;
} = {};

before(async function () {
  const drilldown = await import("./drilldown/route.ts");
  const exportCsv = await import("./drilldown/export/route.ts");
  const vendor360 = await import("./mikes-360/vendor/route.ts");
  const customer360 = await import("./mikes-360/customer/route.ts");
  const productLine360 = await import("./mikes-360/product-line/route.ts");
  const product360 = await import("./mikes-360/product/route.ts");
  handlers.drilldown = drilldown.GET as Handler;
  handlers.exportCsv = exportCsv.GET as Handler;
  handlers.vendor360 = vendor360.GET as Handler;
  handlers.customer360 = customer360.GET as Handler;
  handlers.productLine360 = productLine360.GET as Handler;
  handlers.product360 = product360.GET as Handler;
});

afterEach(async function () {
  sqlCalls.length = 0;
  sessionBox.current = null;
  await resetCaches();
});

function req(path: string, query: string) {
  return new Request("http://local.test" + path + (query.charAt(0) === "?" ? query : "?" + query));
}

function collectStrings(value: unknown, out: string[] = []): string[] {
  if (value == null) return out;
  if (typeof value === "string") {
    out.push(value);
    return out;
  }
  if (typeof value === "number" || typeof value === "boolean") return out;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) collectStrings(value[i], out);
    return out;
  }
  if (typeof value === "object") {
    const keys = Object.keys(value as Record<string, unknown>);
    for (let i = 0; i < keys.length; i++) collectStrings((value as Record<string, unknown>)[keys[i]], out);
  }
  return out;
}

function assertNoRealNames(body: unknown, extra: string[] = []) {
  const texts = collectStrings(body).join("\n");
  const needles = REAL_NAMES.concat(extra);
  for (let i = 0; i < needles.length; i++) {
    assert.equal(texts.indexOf(needles[i]), -1, "leaked " + needles[i] + " in " + texts.slice(0, 500));
  }
}

async function getDemo(handler: Handler, path: string, query: string) {
  sessionBox.current = demoSession();
  const demo = await readHandlerResponse(await handler(req(path, query)));
  assert.equal(demo.status, 200, JSON.stringify(demo.body && typeof demo.body === "object" ? demo.body.error : demo.body));
  return demo;
}

test("empty Demo invoice lines keep the vendor alias in subtitle, not the decoded name", async function () {
  const alias = overlayVendorAlias(REAL_VENDOR);
  const demo = await getDemo(handlers.drilldown!, "/api/drilldown", "metric=lines&vendor=" + encodeURIComponent(alias));
  assert.equal(Array.isArray(demo.body.rows) ? demo.body.rows.length : 0, 0);
  assert.ok(String(demo.body.subtitle || "").indexOf("Vendor: " + alias) >= 0, String(demo.body.subtitle));
  assertNoRealNames(demo.body);

  const exported = await handlers.exportCsv!(
    req("/api/drilldown/export", "metric=lines&vendor=" + encodeURIComponent(alias) + "&format=csv")
  );
  assert.equal(exported.status, 200);
  const disposition = String(exported.headers.get("content-disposition") || "");
  const csv = await exported.text();
  assertNoRealNames(disposition + "\n" + csv);
  assert.equal(disposition.toLowerCase().indexOf(REAL_VENDOR.toLowerCase()), -1);
});

test("empty Demo AP drill keeps the vendor alias in subtitle", async function () {
  const alias = overlayVendorAlias(REAL_VENDOR);
  const demo = await getDemo(
    handlers.drilldown!,
    "/api/drilldown",
    "dash=ap-open&vendor=" + encodeURIComponent(alias)
  );
  assert.ok(String(demo.body.subtitle || "").indexOf("Vendor: " + alias) >= 0, String(demo.body.subtitle));
  assertNoRealNames(demo.body);
});

test("empty Demo AR drill keeps the customer alias in subtitle", async function () {
  const alias = overlayCustomerFilterAlias(REAL_CUSTOMER);
  const demo = await getDemo(
    handlers.drilldown!,
    "/api/drilldown",
    "dash=ar-open&customer=" + encodeURIComponent(alias)
  );
  assert.ok(String(demo.body.subtitle || "").indexOf("Customer: " + alias) >= 0, String(demo.body.subtitle));
  assertNoRealNames(demo.body);
});

test("empty Demo invoice lines keep the product-line alias in subtitle", async function () {
  const alias = overlayProductLineAlias(REAL_LINE);
  const demo = await getDemo(
    handlers.drilldown!,
    "/api/drilldown",
    "metric=lines&productLine=" + encodeURIComponent(alias)
  );
  assert.equal(Array.isArray(demo.body.rows) ? demo.body.rows.length : 0, 0);
  assert.ok(String(demo.body.subtitle || "").indexOf("Product Line: " + alias) >= 0, String(demo.body.subtitle));
  assertNoRealNames(demo.body);
});

test("empty Demo invoice lines keep the price-group alias in subtitle", async function () {
  const alias = overlayProductLineAlias(REAL_GROUP);
  const demo = await getDemo(
    handlers.drilldown!,
    "/api/drilldown",
    "metric=lines&priceGroup=" + encodeURIComponent(alias)
  );
  assert.equal(Array.isArray(demo.body.rows) ? demo.body.rows.length : 0, 0);
  assert.ok(String(demo.body.subtitle || "").indexOf("Price Group: " + alias) >= 0, String(demo.body.subtitle));
  assertNoRealNames(demo.body);
});

test("empty Demo invoice lines keep the SKU alias in subtitle", async function () {
  const alias = overlaySkuAlias(REAL_SKU, SKU_PREFIXES);
  const demo = await getDemo(
    handlers.drilldown!,
    "/api/drilldown",
    "metric=lines&product=" + encodeURIComponent(alias)
  );
  assert.equal(Array.isArray(demo.body.rows) ? demo.body.rows.length : 0, 0);
  assert.ok(String(demo.body.subtitle || "").indexOf("Product: " + alias) >= 0, String(demo.body.subtitle));
  assertNoRealNames(demo.body);
});

test("empty Demo inventory drill keeps incoming product-line and SKU aliases", async function () {
  const lineAlias = overlayProductLineAlias(REAL_LINE);
  const skuAlias = overlaySkuAlias(REAL_SKU, SKU_PREFIXES);
  const demo = await getDemo(
    handlers.drilldown!,
    "/api/drilldown",
    "dash=inventory&productLine=" + encodeURIComponent(lineAlias) + "&product=" + encodeURIComponent(skuAlias)
  );
  const subtitle = String(demo.body.subtitle || "");
  assert.ok(subtitle.indexOf(lineAlias) >= 0, subtitle);
  assert.ok(subtitle.indexOf(skuAlias) >= 0, subtitle);
  assertNoRealNames(demo.body);
});

test("empty Demo vendor 360 follow-ups use the incoming alias", async function () {
  const alias = overlayVendorAlias(REAL_VENDOR);
  const demo = await getDemo(
    handlers.vendor360!,
    "/api/mikes-360/vendor",
    "vendor=" + encodeURIComponent(alias) + "&skipNarrative=1"
  );
  const questions = ((demo.body.mikeBrief && demo.body.mikeBrief.followUps) || []).map(function (row: { question?: string }) {
    return String(row.question || "");
  });
  assert.ok(questions.length >= 1, "expected follow-ups");
  questions.forEach(function (q: string) {
    assert.ok(q.indexOf(alias) >= 0, q);
  });
  assertNoRealNames(demo.body);
});

test("empty Demo customer 360 has no decoded customer name in any field", async function () {
  const alias = overlayCustomerFilterAlias(REAL_CUSTOMER);
  const demo = await getDemo(
    handlers.customer360!,
    "/api/mikes-360/customer",
    "customer=" + encodeURIComponent(alias) + "&skipNarrative=1"
  );
  const questions = ((demo.body.mikeBrief && demo.body.mikeBrief.followUps) || []).map(function (row: { question?: string }) {
    return String(row.question || "");
  });
  questions.forEach(function (q: string) {
    assert.equal(q.indexOf(REAL_CUSTOMER), -1, q);
    if (q) assert.ok(q.indexOf(alias) >= 0, q);
  });
  assertNoRealNames(demo.body);
});

test("empty Demo product-line 360 follow-ups use the incoming alias", async function () {
  const alias = overlayProductLineAlias(REAL_LINE);
  const demo = await getDemo(
    handlers.productLine360!,
    "/api/mikes-360/product-line",
    "productLine=" + encodeURIComponent(alias) + "&skipNarrative=1"
  );
  const questions = ((demo.body.mikeBrief && demo.body.mikeBrief.followUps) || []).map(function (row: { question?: string }) {
    return String(row.question || "");
  });
  assert.ok(questions.length >= 1, "expected follow-ups");
  questions.forEach(function (q: string) {
    assert.ok(q.indexOf(alias) >= 0 || q.indexOf(alias.split("-")[0]) >= 0, q);
  });
  assertNoRealNames(demo.body);
});

test("Demo open-order drill caption keeps the SKU alias while SQL uses the warehouse SKU", async function () {
  const alias = overlaySkuAlias(REAL_SKU, SKU_PREFIXES);
  assert.notEqual(alias, REAL_SKU);
  sessionBox.current = demoSession();
  const { loadOpenOrderDrilldown } = await import("../lib/loadOpenOrderDrilldown.ts");
  const data = await loadOpenOrderDrilldown(
    req("/api/drilldown", "dash=orders&metric=openOrders&product=" + encodeURIComponent(alias)),
    "orders"
  );
  const subtitle = String((data && data.subtitle) || "");
  assert.ok(subtitle.indexOf("Product: " + alias) >= 0, subtitle);
  assert.equal(subtitle.indexOf(REAL_SKU), -1, subtitle);
  assert.equal(subtitle.indexOf("STELPRO"), -1, subtitle);
  const boundReal = sqlCalls.some(function (call) {
    return call.values.some(function (value) {
      return value === REAL_SKU;
    });
  });
  const boundAlias = sqlCalls.some(function (call) {
    return call.values.some(function (value) {
      return value === alias;
    });
  });
  assert.ok(boundReal, "expected the open-order query to bind the warehouse SKU");
  assert.equal(boundAlias, false, "Demo invert must not leave the alias in SQL binds");
});

test("empty Demo product 360 follow-ups hide the real SKU", async function () {
  const alias = overlaySkuAlias(REAL_SKU, SKU_PREFIXES);
  const demo = await getDemo(
    handlers.product360!,
    "/api/mikes-360/product",
    "product=" + encodeURIComponent(alias) + "&skipNarrative=1"
  );
  const questions = ((demo.body.mikeBrief && demo.body.mikeBrief.followUps) || []).map(function (row: { question?: string }) {
    return String(row.question || "");
  });
  assert.ok(questions.length >= 1, "expected follow-ups");
  questions.forEach(function (q: string) {
    assert.equal(q.indexOf(REAL_SKU), -1, q);
    assert.equal(q.indexOf("STELPRO"), -1, q);
  });
  const hrefs = (demo.body.hrefs || {}) as Record<string, string>;
  ["margin", "orders", "inventory", "returns"].forEach(function (key) {
    const href = String(hrefs[key] || "");
    assert.ok(href.indexOf(encodeURIComponent(alias)) >= 0 || href.indexOf(alias) >= 0, key + " " + href);
    assert.equal(href.indexOf(REAL_SKU), -1, key + " " + href);
    assert.equal(href.indexOf("STELPRO"), -1, key + " " + href);
  });
  assertNoRealNames(demo.body);
});
