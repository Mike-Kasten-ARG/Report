/**
 * Route-level Demo product-line invert. Invokes the real Next.js handlers.
 * Mocks auth() and getSql() only — decode must happen on the request path.
 */
import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { parseYearMonth } from "../lib/parseYearMonth";
import { overlayProductLine } from "../lib/demo/overlay";
import { DEMO_UNKNOWN_PRODUCT_LINE, overlayProductLineAlias } from "../lib/demo/productLineAlias";
import { readHandlerResponse } from "../lib/auth/salesmanScopeRouteHarness";

async function resetCandidateCache() {
  const { resetProductLineCandidateCacheForTests } = await import("../lib/demo/resolveIdentityFilter");
  resetProductLineCandidateCacheForTests();
}

const REALS = ["3M", "AMAZON", "SIEMENS"];
const TOTALS: Record<string, { total: number; quantity: number }> = {
  "3M": { total: 24327.2, quantity: 2004 },
  AMAZON: { total: 9105.26, quantity: 50 },
  SIEMENS: { total: 2995.32, quantity: 11 },
};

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

function adminSession() {
  const session = demoSession();
  session.user.forceDemo = false;
  session.user.username = "admin";
  return session;
}

function boundLine(values: unknown[]): string {
  for (let i = 0; i < values.length; i++) {
    const raw = String(values[i] == null ? "" : values[i]).trim();
    if (!raw) continue;
    if (raw === DEMO_UNKNOWN_PRODUCT_LINE) return raw;
    const parts = raw.split(",");
    for (let p = 0; p < parts.length; p++) {
      const part = parts[p].trim();
      if (REALS.indexOf(part) >= 0 || part === DEMO_UNKNOWN_PRODUCT_LINE) return raw;
    }
  }
  return "";
}

function rowsForSql(sqlText: string, values: unknown[]) {
  if (/SELECT DISTINCT/i.test(sqlText) && /PROD\.LINE/i.test(sqlText) && !/PRICE\.GROUP/i.test(sqlText)) {
    return [{ label: "3M" }, { label: "SIEMENS" }];
  }
  if (/SELECT DISTINCT/i.test(sqlText) && /PRICE\.GROUP/i.test(sqlText)) {
    return [{ label: "AMAZON" }];
  }
  if (/sales_ytd/i.test(sqlText)) {
    const line = boundLine(values);
    if (line === "3M") return [{ sales_ytd: 24327.2, sales_lytd: 0, gp_ytd: 0, gp_lytd: 0, invoices: 4, skus: 2, customers: 1 }];
    if (line === "AMAZON") return [{ sales_ytd: 9105.26, sales_lytd: 0, gp_ytd: 0, gp_lytd: 0, invoices: 2, skus: 1, customers: 1 }];
    if (line === "SIEMENS") return [{ sales_ytd: 2995.32, sales_lytd: 0, gp_ytd: 0, gp_lytd: 0, invoices: 1, skus: 1, customers: 1 }];
    if (line.indexOf("3M") >= 0 && line.indexOf("AMAZON") >= 0) {
      return [{ sales_ytd: 33432.46, sales_lytd: 0, gp_ytd: 0, gp_lytd: 0, invoices: 6, skus: 3, customers: 2 }];
    }
    return [{ sales_ytd: 0, sales_lytd: 0, gp_ytd: 0, gp_lytd: 0, invoices: 0, skus: 0, customers: 0 }];
  }
  const line = boundLine(values);
  if (line === "3M") return [{ product: "SKU-3M", description: "Tape", total: TOTALS["3M"].total, quantity: TOTALS["3M"].quantity }];
  if (line === "AMAZON") return [{ product: "SKU-AZ", description: "Cable", total: TOTALS.AMAZON.total, quantity: TOTALS.AMAZON.quantity }];
  if (line === "SIEMENS") {
    return [{ product: "SKU-SI", description: "Breaker", total: TOTALS.SIEMENS.total, quantity: TOTALS.SIEMENS.quantity }];
  }
  if (line.indexOf("3M") >= 0 && line.indexOf("AMAZON") >= 0) {
    return [{ product: "SKU-MIX", description: "Mix", total: 33432.46, quantity: 2054 }];
  }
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

process.env.DATABASE_URL = process.env.DATABASE_URL || "postgres://demo-pline-route-test";

type Handler = (request: Request) => Promise<Response>;
const handlers: { products?: Handler; productLine?: Handler } = {};

before(async function () {
  const products = await import("./products/route.ts");
  const productLine = await import("./mikes-360/product-line/route.ts");
  handlers.products = products.GET as Handler;
  handlers.productLine = productLine.GET as Handler;
});

afterEach(async function () {
  sqlCalls.length = 0;
  sessionBox.current = null;
  await resetCandidateCache();
});

function req(path: string, query: string) {
  return new Request("http://local.test" + path + (query.charAt(0) === "?" ? query : "?" + query));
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

function productsTotal(body: unknown) {
  const rows = Array.isArray(body) ? body : [];
  let total = 0;
  for (let i = 0; i < rows.length; i++) {
    total += Number((rows[i] as { total?: unknown }).total) || 0;
  }
  return total;
}

test("Demo alias on /api/products matches admin real-code totals; real code is empty", async function () {
  const alias3m = overlayProductLineAlias("3M");
  const aliasAmazon = overlayProductLineAlias("AMAZON");
  assert.match(alias3m, /^VALE-[0-9A-F]{4,}$/);

  sessionBox.current = adminSession();
  const admin = await readHandlerResponse(await handlers.products!(req("/api/products", "productLine=3M")));
  assert.equal(admin.status, 200, JSON.stringify(admin.body));
  assert.equal(productsTotal(admin.body), TOTALS["3M"].total);
  assert.equal(sqlHasValue("3M"), true);

  sqlCalls.length = 0;
  await resetCandidateCache();
  sessionBox.current = demoSession();
  const demoAlias = await readHandlerResponse(await handlers.products!(req("/api/products", "productLine=" + alias3m)));
  assert.equal(demoAlias.status, 200);
  assert.equal(productsTotal(demoAlias.body), TOTALS["3M"].total);
  assert.equal(sqlHasValue("3M"), true);
  assert.equal(sqlHasValue(alias3m), false);

  sqlCalls.length = 0;
  await resetCandidateCache();
  const demoReal = await readHandlerResponse(await handlers.products!(req("/api/products", "productLine=3M")));
  assert.equal(demoReal.status, 200);
  assert.equal(productsTotal(demoReal.body), 0);
  assert.equal(sqlHasValue(DEMO_UNKNOWN_PRODUCT_LINE), true);
  assert.equal(sqlHasValue("3M"), false);

  sqlCalls.length = 0;
  await resetCandidateCache();
  sessionBox.current = adminSession();
  const adminGroup = await readHandlerResponse(await handlers.products!(req("/api/products", "priceGroup=AMAZON")));
  assert.equal(productsTotal(adminGroup.body), TOTALS.AMAZON.total);

  sqlCalls.length = 0;
  await resetCandidateCache();
  sessionBox.current = demoSession();
  const demoGroup = await readHandlerResponse(await handlers.products!(req("/api/products", "priceGroup=" + aliasAmazon)));
  assert.equal(productsTotal(demoGroup.body), TOTALS.AMAZON.total);
  assert.equal(sqlHasValue("AMAZON"), true);

  sqlCalls.length = 0;
  await resetCandidateCache();
  const demoList = await readHandlerResponse(
    await handlers.products!(req("/api/products", "productLine=" + alias3m + "," + aliasAmazon))
  );
  assert.equal(productsTotal(demoList.body), 33432.46);
  assert.equal(sqlHasValue("3M"), true);
  assert.equal(sqlHasValue("AMAZON"), true);
});

test("Demo product-line 360 alias matches admin YTD; real code is empty; label is the word", async function () {
  const alias3m = overlayProductLineAlias("3M");
  sessionBox.current = adminSession();
  const admin = await readHandlerResponse(
    await handlers.productLine!(req("/api/mikes-360/product-line", "productLine=3M&skipNarrative=1"))
  );
  assert.equal(admin.status, 200);
  assert.equal(Number(admin.body && admin.body.sales && admin.body.sales.ytd), TOTALS["3M"].total);

  sqlCalls.length = 0;
  await resetCandidateCache();
  sessionBox.current = demoSession();
  const demo = await readHandlerResponse(
    await handlers.productLine!(req("/api/mikes-360/product-line", "productLine=" + alias3m + "&skipNarrative=1"))
  );
  assert.equal(demo.status, 200);
  assert.equal(Number(demo.body && demo.body.sales && demo.body.sales.ytd), TOTALS["3M"].total);
  assert.equal(demo.body.identity.name, overlayProductLine("3M"));
  assert.equal(demo.body.identity.name, alias3m.split("-")[0]);
  assert.equal(overlayProductLine(alias3m), overlayProductLine("3M"));
  assert.equal(sqlHasValue("3M"), true);
  assert.equal(sqlHasValue(alias3m), false);

  sqlCalls.length = 0;
  await resetCandidateCache();
  const leaked = await readHandlerResponse(
    await handlers.productLine!(req("/api/mikes-360/product-line", "productLine=3M&skipNarrative=1"))
  );
  assert.equal(leaked.status, 200);
  assert.equal(Number(leaked.body && leaked.body.sales && leaked.body.sales.ytd), 0);
  assert.equal(sqlHasValue(DEMO_UNKNOWN_PRODUCT_LINE), true);
});
