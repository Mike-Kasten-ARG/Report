/**
 * Route-level Demo leak scan for filter / option lists.
 * vendors[] uses the same alias as row.vendor; a real vendor in Demo
 * becomes DEMO_UNKNOWN_VENDOR. Product-line / price-group lists stay
 * aliased. Salesman option values stay real codes (#339).
 */
import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { parseYearMonth } from "../lib/parseYearMonth";
import { DEMO_UNKNOWN_VENDOR, overlayCustomerName, overlaySalesmanName, overlayVendorName } from "../lib/demo/overlay";
import { overlayProductLineAlias } from "../lib/demo/productLineAlias";
import { readHandlerResponse } from "../lib/auth/salesmanScopeRouteHarness";

async function resetCaches() {
  const { resetProductLineCandidateCacheForTests } = await import("../lib/demo/resolveIdentityFilter");
  resetProductLineCandidateCacheForTests();
}

const REAL_VENDORS = ["3M", "ABB", "KRALOY", "LITTELFUSE, INC / AD"];
const AP_ONLY_VENDORS = ["AETNA", "AFC WIRE/ AD", "ALL STAR LIGHTING"];
const VENDOR_CODE = "02641";
const REAL_CUSTOMER = "PINNACLEELECTRIC";
const REAL_CUST_NUM = "0000189";
const PRODUCT_LINES = ["3M", "AMAZON", "ABB"];
const PRICE_GROUPS = ["APELIO"];

function scorecardPeer(vendor: string, name: string) {
  return {
    vendor: vendor,
    name: name,
    sales: 100,
    gp: 20,
    lines: 2,
    ytd: 100,
    lytd: 80,
    orig_qty: 10,
    bo_qty: 0,
    return_sales: 0,
    growth: 20,
    growth_pct: 25,
    gp_pct: 20,
    fill_pct: 100,
    return_pct: 0,
    s0: 10,
    g0: 2,
    sly0: 8,
    gly0: 1,
    s1: 0,
    g1: 0,
    sly1: 0,
    gly1: 0,
    s2: 0,
    g2: 0,
    sly2: 0,
    gly2: 0,
    s3: 0,
    g3: 0,
    sly3: 0,
    gly3: 0,
    s4: 0,
    g4: 0,
    sly4: 0,
    gly4: 0,
    s5: 0,
    g5: 0,
    sly5: 0,
    gly5: 0,
  };
}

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
  if (/cust_num/i.test(sqlText) && /as name/i.test(sqlText)) {
    return [{ cust_num: REAL_CUST_NUM, name: REAL_CUSTOMER }];
  }
  if (/SELECT DISTINCT/i.test(sqlText) && /nte_accounting_open_ar/i.test(sqlText) && /as label/i.test(sqlText)) {
    return [{ label: REAL_CUSTOMER }];
  }
  if (/SELECT DISTINCT/i.test(sqlText) && /nte_accounting_open_ap/i.test(sqlText) && /as label/i.test(sqlText)) {
    return AP_ONLY_VENDORS.map(function (label) {
      return { label: label };
    });
  }
  if (/SELECT DISTINCT/i.test(sqlText) && /nte_accounting_payments_ap/i.test(sqlText) && /as label/i.test(sqlText)) {
    return AP_ONLY_VENDORS.map(function (label) {
      return { label: label };
    });
  }
  if (/PRIMARY\.VENDOR/i.test(sqlText) && /as label/i.test(sqlText)) {
    return REAL_VENDORS.map(function (label) {
      return { label: label };
    });
  }
  if (/PRIMARY\.VENDOR/i.test(sqlText) && /as vendor/i.test(sqlText) && /GROUP BY line\.vendor/i.test(sqlText)) {
    const vendor = boundNeedle(values, [VENDOR_CODE, DEMO_UNKNOWN_VENDOR].concat(REAL_VENDORS));
    if (vendor === DEMO_UNKNOWN_VENDOR) return [];
    if (!vendor || vendor === VENDOR_CODE) return [scorecardPeer(VENDOR_CODE, "3M")];
    return [];
  }
  if (/nte_accounting_open_ap/i.test(sqlText)) {
    const vendor = boundNeedle(values, AP_ONLY_VENDORS.concat([VENDOR_CODE, DEMO_UNKNOWN_VENDOR]));
    if (vendor === DEMO_UNKNOWN_VENDOR) return [];
    if (!vendor || vendor === "ALL STAR LIGHTING" || vendor === VENDOR_CODE) {
      return [
        { kind: "kpi", label: "all", n: 2, balance: 50, disc: 1 },
        { kind: "overdue", label: "all", n: 1, balance: 20, disc: 0 },
      ];
    }
    return [];
  }
  if (/nte_accounting_open_ar/i.test(sqlText)) {
    const customer = boundNeedle(values, [REAL_CUSTOMER, REAL_CUST_NUM]);
    if (customer && customer !== REAL_CUSTOMER && customer !== REAL_CUST_NUM) return [];
    return [
      { kind: "kpi", label: "all", n: 3, balance: 75, disc: 0 },
      { kind: "overdue", label: "all", n: 1, balance: 25, disc: 0 },
    ];
  }
  const vendor = boundNeedle(values, REAL_VENDORS.concat(AP_ONLY_VENDORS).concat([VENDOR_CODE, DEMO_UNKNOWN_VENDOR]));
  if (vendor === DEMO_UNKNOWN_VENDOR) return [];
  if (vendor === "3M" || vendor === VENDOR_CODE || !vendor) {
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
const handlers: {
  topProducts?: Handler;
  filters?: Handler;
  vendor360?: Handler;
  scorecard?: Handler;
  apOpen?: Handler;
  arOpen?: Handler;
} = {};

before(async function () {
  const topProducts = await import("./top-products/route.ts");
  const filters = await import("./filters/route.ts");
  const vendor360 = await import("./mikes-360/vendor/route.ts");
  const scorecard = await import("./vendor-scorecard/route.ts");
  const apOpen = await import("./ap/open/route.ts");
  const arOpen = await import("./ar/open/route.ts");
  handlers.topProducts = topProducts.GET as Handler;
  handlers.filters = filters.GET as Handler;
  handlers.vendor360 = vendor360.GET as Handler;
  handlers.scorecard = scorecard.GET as Handler;
  handlers.apOpen = apOpen.GET as Handler;
  handlers.arOpen = arOpen.GET as Handler;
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

function hrefVendor(href: string) {
  const raw = String(href || "");
  const qAt = raw.indexOf("?");
  if (qAt < 0) return "";
  return decodeURIComponent(new URLSearchParams(raw.slice(qAt + 1).replace(/\+/g, " ")).get("vendor") || "");
}

test("Demo vendor 360 keeps a numeric vendor code and the AP href", async function () {
  sessionBox.current = demoSession();
  const demo = await readHandlerResponse(
    await handlers.vendor360!(req("/api/mikes-360/vendor", "vendor=" + VENDOR_CODE + "&core=1&skipNarrative=1"))
  );
  assert.equal(demo.status, 200, JSON.stringify(demo.body && demo.body.error));
  assert.equal(sqlHasValue(VENDOR_CODE), true);
  assert.equal(sqlHasValue(DEMO_UNKNOWN_VENDOR), false);
  assert.equal(demo.body.selectedVendor, VENDOR_CODE);
  assert.equal(demo.body.identity && demo.body.identity.vendor, VENDOR_CODE);
  assert.equal(hrefVendor(demo.body.hrefs && demo.body.hrefs.ap), VENDOR_CODE);
});

test("Demo vendor scorecard keeps a numeric vendor code on selected.vendor", async function () {
  sessionBox.current = demoSession();
  const demo = await readHandlerResponse(
    await handlers.scorecard!(req("/api/vendor-scorecard", "vendor=" + VENDOR_CODE + "&single=1"))
  );
  assert.equal(demo.status, 200, JSON.stringify(demo.body && demo.body.error));
  assert.equal(sqlHasValue(VENDOR_CODE), true);
  assert.equal(sqlHasValue(DEMO_UNKNOWN_VENDOR), false);
  assert.equal(demo.body.selected && demo.body.selected.vendor, VENDOR_CODE);
  assert.equal(demo.body.selected && demo.body.selected.name, overlayVendorName("3M"));
});

test("Demo AP-only vendor alias returns the same rows as admin with the real name", async function () {
  const real = "ALL STAR LIGHTING";
  const alias = overlayVendorName(real);
  sessionBox.current = adminSession();
  const admin = await readHandlerResponse(
    await handlers.apOpen!(req("/api/ap/open", "vendor=" + encodeURIComponent(real)))
  );
  assert.equal(admin.status, 200, JSON.stringify(admin.body && admin.body.error));
  assert.equal(admin.body.kpis && admin.body.kpis.invoices, 2);
  assert.equal(admin.body.kpis && admin.body.kpis.balance, 50);
  assert.deepEqual(admin.body.vendors, AP_ONLY_VENDORS);

  sqlCalls.length = 0;
  await resetCaches();
  sessionBox.current = demoSession();
  const demo = await readHandlerResponse(
    await handlers.apOpen!(req("/api/ap/open", "vendor=" + encodeURIComponent(alias)))
  );
  assert.equal(demo.status, 200, JSON.stringify(demo.body && demo.body.error));
  assert.equal(sqlHasValue(real), true);
  assert.equal(sqlHasValue(alias), false);
  assert.equal(demo.body.kpis && demo.body.kpis.invoices, 2);
  assert.equal(demo.body.kpis && demo.body.kpis.balance, 50);
  assert.equal(demo.body.selectedVendor, alias);
});

test("Demo AR customer filter alias inverts against the disguised customers[] list", async function () {
  const alias = overlayCustomerName(REAL_CUSTOMER);
  sessionBox.current = demoSession();
  const demo = await readHandlerResponse(
    await handlers.arOpen!(req("/api/ar/open", "customer=" + encodeURIComponent(alias)))
  );
  assert.equal(demo.status, 200, JSON.stringify(demo.body && demo.body.error));
  assert.equal(sqlHasValue(REAL_CUSTOMER), true);
  assert.equal(sqlHasValue(alias), false);
  assert.equal(demo.body.selectedCustomer, alias);
});
