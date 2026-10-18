/**
 * Route-level Demo leak scan: no real brand codes in product-line 360
 * follow-ups or invoice line drilldowns. SKU aliases invert; real SKUs
 * become DEMO_UNKNOWN_SKU.
 */
import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { parseYearMonth } from "../lib/parseYearMonth";
import { overlayProductLine } from "../lib/demo/overlay";
import { overlayProductLineAlias } from "../lib/demo/productLineAlias";
import { DEMO_UNKNOWN_SKU, collectSkuPrefixes, overlaySkuAlias } from "../lib/demo/skuAlias";
import { readHandlerResponse } from "../lib/auth/salesmanScopeRouteHarness";

async function resetCaches() {
  const { resetProductLineCandidateCacheForTests } = await import("../lib/demo/resolveIdentityFilter");
  resetProductLineCandidateCacheForTests();
}

const REAL_BRANDS = ["3M", "AMAZON", "ABB", "KRALOY", "MCAL", "RACO", "SIEMENS", "EATON", "HUBBELL"];
const PRODUCT_LINES = ["3M", "AMAZON", "ABB", "SIEMENS", "EATON", "HUBBELL"];
const SKU_PRODS = ["3M-1700-3/4X60FT", "KRALOY-44", "KRALOY", "MCAL-100", "RACO-900"];
const SKU_PREFIXES = collectSkuPrefixes(SKU_PRODS, PRODUCT_LINES);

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

function boundNeedle(values: unknown[], needles: string[]) {
  for (let i = 0; i < values.length; i++) {
    const raw = String(values[i] == null ? "" : values[i]).trim();
    if (!raw) continue;
    const parts = raw.split(",");
    for (let p = 0; p < parts.length; p++) {
      const part = parts[p].trim();
      if (needles.indexOf(part) >= 0) return part;
    }
  }
  return "";
}

function rowsForSql(sqlText: string, values: unknown[]) {
  if (/SELECT DISTINCT/i.test(sqlText) && /PROD\.LINE/i.test(sqlText) && !/PRICE\.GROUP/i.test(sqlText)) {
    return PRODUCT_LINES.map(function (label) {
      return { label: label };
    });
  }
  if (/SELECT DISTINCT/i.test(sqlText) && /PRICE\.GROUP/i.test(sqlText)) {
    return [{ label: "AMAZON" }];
  }
  if (/SELECT DISTINCT/i.test(sqlText) && /as label/i.test(sqlText) && /d\."PROD"/i.test(sqlText) && !/PROD\.LINE/i.test(sqlText)) {
    return SKU_PRODS.map(function (label) {
      return { label: label };
    });
  }
  if (/sales_ytd/i.test(sqlText)) {
    const line = boundNeedle(values, REAL_BRANDS.concat(["__demo_unknown_pline__"]));
    if (line === "AMAZON" || line === "3M") {
      return [{ sales_ytd: 9105.26, sales_lytd: 0, gp_ytd: 0, gp_lytd: 0, invoices: 2, skus: 2, customers: 1 }];
    }
    return [{ sales_ytd: 0, sales_lytd: 0, gp_ytd: 0, gp_lytd: 0, invoices: 0, skus: 0, customers: 0 }];
  }
  if (/PROD\.DESC/i.test(sqlText) || /as prod_desc/i.test(sqlText) || /d\."PROD"/i.test(sqlText)) {
    const sku = boundNeedle(values, [
      "3M-1700-3/4X60FT",
      "KRALOY-44",
      DEMO_UNKNOWN_SKU,
      overlaySkuAlias("3M-1700-3/4X60FT", SKU_PREFIXES),
      overlaySkuAlias("KRALOY-44", SKU_PREFIXES),
    ]);
    if (sku === DEMO_UNKNOWN_SKU) return [];
    return [
      {
        invoice_num: "1001",
        inv_date: "2026-01-15",
        prod: "3M-1700-3/4X60FT",
        prod_desc: "3M vinyl electrical tape",
        qty: 2,
        line_ext: "12.00",
        vendor: "RACO",
        salesman: "CHAIM KLEIN",
        state: "GA",
      },
      {
        invoice_num: "1002",
        inv_date: "2026-01-16",
        prod: "KRALOY",
        prod_desc: "KRALOY PVC conduit",
        qty: 1,
        line_ext: "8.00",
        vendor: "MCAL",
        salesman: "Lee",
        state: "GA",
      },
    ];
  }
  return [{ product: "3M-1700-3/4X60FT", description: "3M tape", total: 12, quantity: 2 }];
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

process.env.DATABASE_URL = process.env.DATABASE_URL || "postgres://demo-brand-text-route-test";

type Handler = (request: Request) => Promise<Response>;
const handlers: { productLine?: Handler; drilldown?: Handler } = {};

before(async function () {
  const productLine = await import("./mikes-360/product-line/route.ts");
  const drilldown = await import("./drilldown/route.ts");
  handlers.productLine = productLine.GET as Handler;
  handlers.drilldown = drilldown.GET as Handler;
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

function assertNoRealBrands(body: unknown, extra: string[] = []) {
  const texts = collectStrings(body).join("\n");
  const needles = REAL_BRANDS.concat(extra);
  for (let i = 0; i < needles.length; i++) {
    assert.equal(texts.indexOf(needles[i]), -1, "leaked " + needles[i] + " in " + texts.slice(0, 400));
  }
}

function sqlHasValue(needle: string) {
  const want = String(needle).toLowerCase();
  for (let c = 0; c < sqlCalls.length; c++) {
    for (let i = 0; i < sqlCalls[c].values.length; i++) {
      const value = sqlCalls[c].values[i];
      if (value == null) continue;
      const parts = String(value).split(",");
      for (let p = 0; p < parts.length; p++) {
        if (parts[p].trim().toLowerCase() === want) return true;
      }
    }
  }
  return false;
}

test("Demo product-line 360 follow-ups and identity hide real brand codes", async function () {
  const aliasAmazon = overlayProductLineAlias("AMAZON");
  sessionBox.current = demoSession();
  const demo = await readHandlerResponse(
    await handlers.productLine!(req("/api/mikes-360/product-line", "productLine=" + aliasAmazon + "&skipNarrative=1"))
  );
  assert.equal(demo.status, 200, JSON.stringify(demo.body && demo.body.error));
  assert.equal(demo.body.identity.name, overlayProductLine("AMAZON"));
  const questions = ((demo.body.mikeBrief && demo.body.mikeBrief.followUps) || []).map(function (row: { question?: string }) {
    return String(row.question || "");
  });
  assert.ok(questions.length >= 1, "expected follow-ups");
  questions.forEach(function (q: string) {
    assert.equal(q.indexOf("AMAZON"), -1, q);
    assert.ok(q.indexOf(aliasAmazon) >= 0 || q.indexOf(overlayProductLine("AMAZON")) >= 0, q);
  });
  assertNoRealBrands(demo.body);
});

test("Demo invoice line drilldown hides SKU prefixes and treats a real SKU as unknown", async function () {
  const aliasAmazon = overlayProductLineAlias("AMAZON");
  const aliasSku = overlaySkuAlias("3M-1700-3/4X60FT", SKU_PREFIXES);
  sessionBox.current = demoSession();
  const lines = await readHandlerResponse(
    await handlers.drilldown!(req("/api/drilldown", "dash=invoice&metric=lines&productLine=" + aliasAmazon))
  );
  assert.equal(lines.status, 200, JSON.stringify(lines.body && lines.body.error));
  assert.equal(String(lines.body.subtitle || "").indexOf("AMAZON"), -1);
  assert.ok(String(lines.body.subtitle || "").indexOf(aliasAmazon) >= 0);
  assertNoRealBrands(lines.body, ["CHAIM"]);
  const rows = Array.isArray(lines.body.rows) ? lines.body.rows : [];
  assert.ok(rows.length >= 1);
  assert.equal(String(rows[0].prod || "").indexOf("3M"), -1);
  assert.equal(String(rows[0].prodDesc || "").indexOf("3M"), -1);

  sqlCalls.length = 0;
  await resetCaches();
  const decoded = await readHandlerResponse(
    await handlers.drilldown!(req("/api/drilldown", "dash=invoice&metric=lines&product=" + encodeURIComponent(aliasSku)))
  );
  assert.equal(decoded.status, 200);
  assert.equal(sqlHasValue("3M-1700-3/4X60FT"), true);
  assert.equal(sqlHasValue(aliasSku), false);

  sqlCalls.length = 0;
  await resetCaches();
  const real = await readHandlerResponse(
    await handlers.drilldown!(req("/api/drilldown", "dash=invoice&metric=lines&product=" + encodeURIComponent("3M-1700-3/4X60FT")))
  );
  assert.equal(real.status, 200);
  assert.equal(sqlHasValue(DEMO_UNKNOWN_SKU), true);
  assert.equal(sqlHasValue("3M-1700-3/4X60FT"), false);
  assert.equal((Array.isArray(real.body.rows) ? real.body.rows : []).length, 0);
});

test("Demo invert of a non-product-line SKU prefix (KRALOY) hits the warehouse code", async function () {
  const alias = overlaySkuAlias("KRALOY-44", SKU_PREFIXES);
  assert.equal(alias.indexOf("KRALOY"), -1);
  assert.equal(PRODUCT_LINES.indexOf("KRALOY"), -1);
  sessionBox.current = demoSession();
  const decoded = await readHandlerResponse(
    await handlers.drilldown!(req("/api/drilldown", "dash=invoice&metric=lines&product=" + encodeURIComponent(alias)))
  );
  assert.equal(decoded.status, 200, JSON.stringify(decoded.body && decoded.body.error));
  assert.equal(sqlHasValue("KRALOY-44"), true);
  assert.equal(sqlHasValue(alias), false);
  assert.equal(sqlHasValue(DEMO_UNKNOWN_SKU), false);
});
