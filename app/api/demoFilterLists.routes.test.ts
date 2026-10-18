/**
 * Route-level Demo leak scan for filter / option lists.
 * vendors[] uses the same alias as row.vendor; a real vendor in Demo
 * becomes DEMO_UNKNOWN_VENDOR. Product-line / price-group lists stay
 * aliased. Salesman option values stay real codes (#339).
 */
import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { parseYearMonth } from "../lib/parseYearMonth";
import { DEMO_UNKNOWN_VENDOR, overlaySalesmanName, overlayVendorName } from "../lib/demo/overlay";
import { overlayProductLineAlias } from "../lib/demo/productLineAlias";
import { readHandlerResponse } from "../lib/auth/salesmanScopeRouteHarness";

async function resetCaches() {
  const { resetProductLineCandidateCacheForTests } = await import("../lib/demo/resolveIdentityFilter");
  resetProductLineCandidateCacheForTests();
}

const REAL_VENDORS = ["3M", "ABB", "KRALOY", "LITTELFUSE, INC / AD"];
const PRODUCT_LINES = ["3M", "AMAZON", "ABB"];
const PRICE_GROUPS = ["APELIO"];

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
  if (/slmn_name_full/i.test(sqlText) && /as value/i.test(sqlText)) {
    return [
      { value: "CT", label: "CHAIM KLEIN" },
      { value: "H", label: "LEE" },
    ];
  }
  if (/SELECT DISTINCT/i.test(sqlText) && /as branch/i.test(sqlText)) {
    return [{ branch: "1" }, { branch: "10" }];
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
  if (/PRIMARY\.VENDOR/i.test(sqlText) && /as label/i.test(sqlText)) {
    return REAL_VENDORS.map(function (label) {
      return { label: label };
    });
  }
  const vendor = boundNeedle(values, REAL_VENDORS.concat([DEMO_UNKNOWN_VENDOR]));
  if (vendor === DEMO_UNKNOWN_VENDOR) return [];
  if (vendor === "3M" || !vendor) {
    return [
      {
        product: "3M-1700-3/4X60FT",
        description: "3M vinyl tape",
        product_line: "3M",
        price_group: "APELIO",
        vendor: "3M",
        sales: 12,
        units: 2,
        hits: 1,
        gp: 4,
        gp_pct: 33.3,
      },
    ];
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

process.env.DATABASE_URL = process.env.DATABASE_URL || "postgres://demo-filter-lists-route-test";

type Handler = (request: Request) => Promise<Response>;
const handlers: { topProducts?: Handler; filters?: Handler } = {};

before(async function () {
  const topProducts = await import("./top-products/route.ts");
  const filters = await import("./filters/route.ts");
  handlers.topProducts = topProducts.GET as Handler;
  handlers.filters = filters.GET as Handler;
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
  const needles = REAL_VENDORS.concat(PRODUCT_LINES).concat(extra);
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

test("Demo /api/top-products disguises vendors[] with the same alias as rows", async function () {
  sessionBox.current = demoSession();
  const demo = await readHandlerResponse(await handlers.topProducts!(req("/api/top-products", "limit=10")));
  assert.equal(demo.status, 200, JSON.stringify(demo.body && demo.body.error));
  const vendors = Array.isArray(demo.body.vendors) ? demo.body.vendors : [];
  assert.ok(vendors.length >= 1);
  assert.deepEqual(
    vendors,
    REAL_VENDORS.map(function (name) {
      return overlayVendorName(name);
    })
  );
  const rows = Array.isArray(demo.body.products) ? demo.body.products : [];
  assert.ok(rows.length >= 1);
  assert.equal(rows[0].vendor, overlayVendorName("3M"));
  assert.equal(rows[0].vendor, vendors[0]);
  assertNoRealBrands(demo.body, ["CHAIM", "LITTELFUSE"]);
});

test("Demo vendor filter alias inverts; a real vendor name is unknown", async function () {
  const alias = overlayVendorName("3M");
  sessionBox.current = demoSession();
  const decoded = await readHandlerResponse(
    await handlers.topProducts!(req("/api/top-products", "vendor=" + encodeURIComponent(alias)))
  );
  assert.equal(decoded.status, 200, JSON.stringify(decoded.body && decoded.body.error));
  assert.equal(sqlHasValue("3M"), true);
  assert.equal(sqlHasValue(alias), false);
  assert.ok((Array.isArray(decoded.body.products) ? decoded.body.products : []).length >= 1);

  sqlCalls.length = 0;
  await resetCaches();
  const real = await readHandlerResponse(await handlers.topProducts!(req("/api/top-products", "vendor=3M")));
  assert.equal(real.status, 200);
  assert.equal(sqlHasValue(DEMO_UNKNOWN_VENDOR), true);
  assert.equal(sqlHasValue("3M"), false);
  assert.equal((Array.isArray(real.body.products) ? real.body.products : []).length, 0);
});

test("Demo /api/filters aliases product-line and price-group lists; salesman codes stay real", async function () {
  sessionBox.current = demoSession();
  const demo = await readHandlerResponse(await handlers.filters!(req("/api/filters", "")));
  assert.equal(demo.status, 200, JSON.stringify(demo.body && demo.body.error));
  const lines = Array.isArray(demo.body.productLines) ? demo.body.productLines : [];
  assert.ok(lines.length >= 1);
  assert.equal(lines[0].value, overlayProductLineAlias("3M"));
  assert.equal(String(lines[0].value).indexOf("3M"), -1);
  const groups = Array.isArray(demo.body.priceGroups) ? demo.body.priceGroups : [];
  assert.equal(groups[0].value, overlayProductLineAlias("APELIO"));
  assert.deepEqual(demo.body.salesmen, ["CT", "H"]);
  const opts = Array.isArray(demo.body.salesmanOptions) ? demo.body.salesmanOptions : [];
  assert.equal(opts[0].value, "CT");
  assert.equal(opts[0].label, overlaySalesmanName("CT"));
  assert.equal(String(opts[0].label).indexOf("CHAIM"), -1);
  assert.deepEqual(demo.body.branches, ["1", "10"]);
  assertNoRealBrands(demo.body, ["CHAIM"]);
});

test("non-Demo /api/top-products keeps raw vendor names", async function () {
  sessionBox.current = adminSession();
  const admin = await readHandlerResponse(await handlers.topProducts!(req("/api/top-products", "limit=10")));
  assert.equal(admin.status, 200, JSON.stringify(admin.body && admin.body.error));
  assert.deepEqual(admin.body.vendors, REAL_VENDORS);
  assert.equal(admin.body.products[0].vendor, "3M");
});
