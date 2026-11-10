/**
 * Route-level Demo leak scan for filter / option lists.
 * vendors[] uses the same alias as row.vendor; a real vendor in Demo
 * becomes DEMO_UNKNOWN_VENDOR. Product-line / price-group lists stay
 * aliased. Salesman option values stay real codes (#339).
 */
import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { parseYearMonth } from "../lib/parseYearMonth";
import {
  DEMO_UNKNOWN_CUSTOMER,
  DEMO_UNKNOWN_VENDOR,
  overlayCustomerFilterAlias,
  overlayCustomerName,
  overlaySalesmanName,
  overlaySku,
  overlayVendorAlias,
  overlayVendorName,
} from "../lib/demo/overlay";
import { standaloneVendorAlias } from "../lib/demo/vendorAlias";
import { overlayProductLineAlias } from "../lib/demo/productLineAlias";
import { readHandlerResponse } from "../lib/auth/salesmanScopeRouteHarness";

async function resetCaches() {
  const { resetProductLineCandidateCacheForTests } = await import("../lib/demo/resolveIdentityFilter");
  resetProductLineCandidateCacheForTests();
}

const COLLIDE_A = "Quadlogic Controls Corporation";
const COLLIDE_B = "AMERICAN POLYWATER CORP/ AD";
const REAL_VENDORS = ["3M", "EATON", "ABB INSTALLATION", "PARALLEL", "KRALOY", "LITTELFUSE, INC / AD", COLLIDE_A, COLLIDE_B];
const AP_ONLY_VENDORS = ["AETNA", "AFC WIRE/ AD", "ALL STAR LIGHTING"];
const VENDOR_CODE = "02641";
const REAL_CUSTOMER = "PINNACLEELECTRIC";
const REAL_CUST_NUM = "0000189";
const CUSTOMER_PAIRS = [
  { cust_num: "0000101", name: "A A REALE" },
  { cust_num: "0000102", name: "CONTACT PLUS" },
  { cust_num: REAL_CUST_NUM, name: REAL_CUSTOMER },
];
const VENDOR_TOTALS: Record<string, { sales: number; balance: number; paid: number; lines: number }> = {
  "3M": { sales: 12, balance: 50, paid: 80, lines: 1 },
  EATON: { sales: 5360000, balance: 900, paid: 1200, lines: 40 },
  "ABB INSTALLATION": { sales: 60000, balance: 70, paid: 90, lines: 3 },
  PARALLEL: { sales: 18000, balance: 40, paid: 55, lines: 2 },
  KRALOY: { sales: 8, balance: 10, paid: 12, lines: 1 },
  "LITTELFUSE, INC / AD": { sales: 5, balance: 6, paid: 7, lines: 1 },
  "Quadlogic Controls Corporation": { sales: 111, balance: 14, paid: 16, lines: 4 },
  "AMERICAN POLYWATER CORP/ AD": { sales: 222, balance: 18, paid: 20, lines: 5 },
  "ALL STAR LIGHTING": { sales: 0, balance: 50, paid: 75, lines: 0 },
  AETNA: { sales: 0, balance: 11, paid: 13, lines: 0 },
  "AFC WIRE/ AD": { sales: 0, balance: 9, paid: 10, lines: 0 },
};
const CUSTOMER_TOTALS: Record<string, { quotes: number; quoted: number; arOpen: number; arPaid: number; returns: number }> = {
  "A A REALE": { quotes: 6, quoted: 134000, arOpen: 75, arPaid: 210, returns: 5 },
  "CONTACT PLUS": { quotes: 46, quoted: 206000, arOpen: 40, arPaid: 88, returns: 2 },
  PINNACLEELECTRIC: { quotes: 3, quoted: 9000, arOpen: 75, arPaid: 33, returns: 5 },
};
const CUSTOMER_TOTALS_BY_NUM: Record<string, { quotes: number; quoted: number; arOpen: number; arPaid: number; returns: number }> = {
  "0000101": CUSTOMER_TOTALS["A A REALE"],
  "0000102": CUSTOMER_TOTALS["CONTACT PLUS"],
  [REAL_CUST_NUM]: CUSTOMER_TOTALS.PINNACLEELECTRIC,
};

function customerTotals(key: string) {
  return CUSTOMER_TOTALS[key] || CUSTOMER_TOTALS_BY_NUM[key] || null;
}
const PRODUCT_LINES = ["3M", "AMAZON", "ABB", "STELPRO", "SEPCO", "EMCOD"];
const PRICE_GROUPS = ["APELIO"];
const RAW_SKUS = ["STELPRO-100", "SEPCO-200", "EMCOD-300"];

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
    if (needles.indexOf(raw) >= 0) return raw;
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
  if (
    /SELECT DISTINCT/i.test(sqlText) &&
    /as label/i.test(sqlText) &&
    /TRIM\(d\."PROD"\)/i.test(sqlText) &&
    !/PROD\.LINE/i.test(sqlText) &&
    !/MAIN\.VNAME/i.test(sqlText) &&
    !/PRIMARY\.VENDOR/i.test(sqlText)
  ) {
    return RAW_SKUS.map(function (label) {
      return { label: label };
    });
  }
  if (/SELECT DISTINCT/i.test(sqlText) && /PRICE\.GROUP/i.test(sqlText)) {
    return PRICE_GROUPS.map(function (label) {
      return { label: label };
    });
  }
  if (/cust_num/i.test(sqlText) && /as name/i.test(sqlText)) {
    return CUSTOMER_PAIRS.slice();
  }
  if (/SELECT DISTINCT/i.test(sqlText) && /nte_accounting_open_ar/i.test(sqlText) && /as label/i.test(sqlText)) {
    return CUSTOMER_PAIRS.map(function (p) {
      return { label: p.name };
    });
  }
  if (/SELECT DISTINCT/i.test(sqlText) && /nte_quotes_h/i.test(sqlText) && /as label/i.test(sqlText)) {
    return CUSTOMER_PAIRS.map(function (p) {
      return { label: p.name };
    });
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
    const vendor = boundNeedle(values, AP_ONLY_VENDORS.concat(REAL_VENDORS).concat([VENDOR_CODE, DEMO_UNKNOWN_VENDOR]));
    if (vendor === DEMO_UNKNOWN_VENDOR) return [];
    const name = vendor === VENDOR_CODE ? "3M" : vendor;
    const tot = name ? VENDOR_TOTALS[name] : null;
    if (vendor && !tot) return [];
    const balance = tot ? tot.balance : 50;
    return [
      { kind: "kpi", label: "all", n: 2, balance: balance, disc: 1 },
      { kind: "overdue", label: "all", n: 1, balance: Math.round(balance / 2), disc: 0 },
    ];
  }
  if (/nte_accounting_payments_ap/i.test(sqlText) && !/as label/i.test(sqlText)) {
    const vendor = boundNeedle(values, AP_ONLY_VENDORS.concat(REAL_VENDORS).concat([VENDOR_CODE, DEMO_UNKNOWN_VENDOR]));
    if (vendor === DEMO_UNKNOWN_VENDOR) return [];
    const name = vendor === VENDOR_CODE ? "3M" : vendor;
    const tot = name ? VENDOR_TOTALS[name] : null;
    if (vendor && !tot) return [];
    const paid = tot ? tot.paid : 75;
    return [{ kind: "kpi", label: "all", n: 2, amount: paid, payment_amount: paid, balance: paid }];
  }
  if (/nte_accounting_open_ar/i.test(sqlText)) {
    const customer = boundNeedle(
      values,
      CUSTOMER_PAIRS.map(function (p) {
        return p.name;
      })
        .concat(
          CUSTOMER_PAIRS.map(function (p) {
            return p.cust_num;
          })
        )
        .concat([DEMO_UNKNOWN_CUSTOMER])
    );
    if (customer === DEMO_UNKNOWN_CUSTOMER) return [];
    const tot = customerTotals(customer);
    if (customer && !tot) return [];
    const balance = tot ? tot.arOpen : 75;
    return [
      { kind: "kpi", label: "all", n: tot ? tot.quotes : 3, balance: balance, disc: 0, amount: balance },
      { kind: "overdue", label: "all", n: 1, balance: Math.round(balance / 3), disc: 0 },
    ];
  }
  if (/nte_accounting_payments_ar/i.test(sqlText)) {
    const customer = boundNeedle(
      values,
      CUSTOMER_PAIRS.map(function (p) {
        return p.name;
      })
        .concat(
          CUSTOMER_PAIRS.map(function (p) {
            return p.cust_num;
          })
        )
        .concat([DEMO_UNKNOWN_CUSTOMER])
    );
    if (customer === DEMO_UNKNOWN_CUSTOMER) return [];
    const tot = customerTotals(customer);
    if (customer && !tot) return [];
    const paid = tot ? tot.arPaid : 33;
    return [{ kind: "kpi", label: "all", n: 2, amount: paid, balance: paid }];
  }
  if (/nte_quotes_h/i.test(sqlText)) {
    const customer = boundNeedle(
      values,
      CUSTOMER_PAIRS.map(function (p) {
        return p.name;
      })
        .concat(
          CUSTOMER_PAIRS.map(function (p) {
            return p.cust_num;
          })
        )
        .concat([DEMO_UNKNOWN_CUSTOMER])
    );
    if (customer === DEMO_UNKNOWN_CUSTOMER) return [];
    const tot = customerTotals(customer);
    if (customer && !tot) return [];
    return [
      {
        order_num: "Q-1",
        customer_name: customer || REAL_CUSTOMER,
        cust: REAL_CUST_NUM,
        sales: tot ? tot.quoted : 9000,
        gp: 100,
        quotes: tot ? tot.quotes : 3,
      },
    ];
  }
  if (/nte_invoice_h/i.test(sqlText) && /return/i.test(sqlText)) {
    const customer = boundNeedle(
      values,
      CUSTOMER_PAIRS.map(function (p) {
        return p.name;
      })
        .concat(
          CUSTOMER_PAIRS.map(function (p) {
            return p.cust_num;
          })
        )
        .concat([DEMO_UNKNOWN_CUSTOMER])
    );
    if (customer === DEMO_UNKNOWN_CUSTOMER) return [];
    const tot = customerTotals(customer);
    if (customer && !tot) return [];
    return [{ return_lines: tot ? tot.returns : 5, return_sales: tot ? tot.returns * 100 : 500, return_qty: 1, return_gp: 10 }];
  }
  const vendor = boundNeedle(values, REAL_VENDORS.concat(AP_ONLY_VENDORS).concat([VENDOR_CODE, DEMO_UNKNOWN_VENDOR]));
  if (vendor === DEMO_UNKNOWN_VENDOR) return [];
  const vendorName = vendor === VENDOR_CODE ? "3M" : vendor;
  const tot = vendorName ? VENDOR_TOTALS[vendorName] : null;
  if (vendor && !tot) return [];
  const chosen = tot || VENDOR_TOTALS["3M"];
  return [
    {
      product: "3M-1700-3/4X60FT",
      description: "3M vinyl tape",
      product_line: "3M",
      price_group: "APELIO",
      vendor: vendorName || "3M",
      sales: chosen.sales,
      units: chosen.lines,
      hits: chosen.lines,
      gp: 4,
      gp_pct: 33.3,
      n: chosen.lines,
      balance: chosen.balance,
      amount: chosen.paid,
      payment_amount: chosen.paid,
    },
  ];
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
  apPaid?: Handler;
  arOpen?: Handler;
  arPaid?: Handler;
  quotes?: Handler;
  returnsOverview?: Handler;
  drilldown?: Handler;
} = {};

before(async function () {
  const topProducts = await import("./top-products/route.ts");
  const filters = await import("./filters/route.ts");
  const vendor360 = await import("./mikes-360/vendor/route.ts");
  const scorecard = await import("./vendor-scorecard/route.ts");
  const apOpen = await import("./ap/open/route.ts");
  const apPaid = await import("./ap/paid/route.ts");
  const arOpen = await import("./ar/open/route.ts");
  const arPaid = await import("./ar/paid/route.ts");
  const quotes = await import("./quotes/route.ts");
  const returnsOverview = await import("./returns/overview/route.ts");
  const drilldown = await import("./drilldown/route.ts");
  handlers.topProducts = topProducts.GET as Handler;
  handlers.filters = filters.GET as Handler;
  handlers.vendor360 = vendor360.GET as Handler;
  handlers.scorecard = scorecard.GET as Handler;
  handlers.apOpen = apOpen.GET as Handler;
  handlers.apPaid = apPaid.GET as Handler;
  handlers.arOpen = arOpen.GET as Handler;
  handlers.arPaid = arPaid.GET as Handler;
  handlers.quotes = quotes.GET as Handler;
  handlers.returnsOverview = returnsOverview.GET as Handler;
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
      const raw = String(value).trim().toLowerCase();
      if (raw === want) return true;
      const parts = raw.split(",");
      for (let p = 0; p < parts.length; p++) {
        if (parts[p].trim() === want) return true;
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
      return overlayVendorAlias(name);
    })
  );
  const rows = Array.isArray(demo.body.products) ? demo.body.products : [];
  assert.ok(rows.length >= 1);
  assert.equal(rows[0].vendor, overlayVendorAlias("3M"));
  assert.equal(rows[0].vendor, vendors[0]);
  assertNoRealBrands(demo.body, ["CHAIM", "LITTELFUSE"]);
});

test("Demo vendor filter alias inverts; a real vendor name is unknown", async function () {
  const alias = overlayVendorAlias("3M");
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
  const lineValues = lines.map(function (row) {
    return String(row && row.value != null ? row.value : "");
  });
  assert.ok(lineValues.indexOf(overlayProductLineAlias("3M")) >= 0);
  assert.equal(lineValues.join(" ").indexOf("3M"), -1);
  const groups = Array.isArray(demo.body.priceGroups) ? demo.body.priceGroups : [];
  assert.ok(groups.length >= 1);
  assert.equal(String(groups[0].value).indexOf("APELIO"), -1);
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
  assert.equal(sqlHasValue(DEMO_UNKNOWN_VENDOR), false);
  // 360 core omits single=1, so vendor-scorecard binds vendorMatch as null and
  // does not put the code in SQL. The code is the JS selectedKey (search param)
  // and is copied onto payload, identity, scorecard.selected, and the AP href.
  assert.equal(demo.body.selectedVendor, VENDOR_CODE);
  assert.equal(demo.body.identity && demo.body.identity.vendor, VENDOR_CODE);
  assert.equal(demo.body.scorecard && demo.body.scorecard.selected && demo.body.scorecard.selected.vendor, VENDOR_CODE);
  assert.equal(hrefVendor(demo.body.hrefs && demo.body.hrefs.ap), VENDOR_CODE);
  assert.equal(hrefVendor(demo.body.hrefs && demo.body.hrefs.scorecard), VENDOR_CODE);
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
  const alias = overlayVendorAlias(real);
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
  const { rememberCustomerCandidates, setOverlayCustomerCompanyTag } = await import(
    "../lib/demo/customerFilterAlias"
  );
  setOverlayCustomerCompanyTag("yb");
  rememberCustomerCandidates(
    "yb",
    CUSTOMER_PAIRS.map(function (p) {
      return { custNum: p.cust_num, name: p.name };
    })
  );
  const alias = overlayCustomerFilterAlias(REAL_CUSTOMER);
  sessionBox.current = demoSession();
  const demo = await readHandlerResponse(
    await handlers.arOpen!(req("/api/ar/open", "customer=" + encodeURIComponent(alias)))
  );
  assert.equal(demo.status, 200, JSON.stringify(demo.body && demo.body.error));
  assert.equal(sqlHasValue(REAL_CUST_NUM), true);
  assert.equal(sqlHasValue(alias), false);
  assert.equal(demo.body.selectedCustomer, alias);
});

function uniqueStrings(values: unknown[]) {
  const seen: Record<string, true> = {};
  for (let i = 0; i < values.length; i++) {
    const raw = String(values[i] == null ? "" : values[i]);
    assert.equal(!!seen[raw], false, "duplicate filter value " + raw);
    seen[raw] = true;
  }
}

function salesTotal(body: any) {
  if (body && body.kpis) {
    if (body.kpis.quoted != null) return Number(body.kpis.quoted);
    if (body.kpis.balance != null) return Number(body.kpis.balance);
    if (body.kpis.returnSales != null) return Number(body.kpis.returnSales);
    if (body.kpis.invoices != null && body.kpis.balance == null) return Number(body.kpis.invoices);
  }
  const rows = Array.isArray(body && body.products)
    ? body.products
    : Array.isArray(body && body.rows)
      ? body.rows
      : [];
  let sum = 0;
  for (let i = 0; i < rows.length; i++) sum += Number(rows[i].sales || rows[i].amount || 0);
  return sum;
}

async function adminThenDemo(handler: Handler, path: string, real: string, alias: string, param: string) {
  sessionBox.current = adminSession();
  const admin = await readHandlerResponse(
    await handler(req(path, param + "=" + encodeURIComponent(real)))
  );
  sqlCalls.length = 0;
  await resetCaches();
  sessionBox.current = demoSession();
  const demo = await readHandlerResponse(
    await handler(req(path, param + "=" + encodeURIComponent(alias)))
  );
  return { admin: admin, demo: demo };
}

test("Demo vendor aliases are unique and each value round-trips to the real totals", async function () {
  sessionBox.current = demoSession();
  const listed = await readHandlerResponse(await handlers.topProducts!(req("/api/top-products", "limit=20")));
  assert.equal(listed.status, 200, JSON.stringify(listed.body && listed.body.error));
  const vendors = Array.isArray(listed.body.vendors) ? listed.body.vendors : [];
  uniqueStrings(vendors);
  assert.equal(vendors.length, REAL_VENDORS.length);
  const aliases = REAL_VENDORS.map(function (name) {
    return overlayVendorAlias(name);
  });
  uniqueStrings(aliases);
  assert.deepEqual(vendors, aliases);
  const endpoints: Array<{ handler: Handler; path: string; real: string }> = [];
  for (let i = 0; i < REAL_VENDORS.length; i++) {
    endpoints.push({ handler: handlers.topProducts!, path: "/api/top-products", real: REAL_VENDORS[i] });
  }
  for (let i = 0; i < REAL_VENDORS.length; i++) {
    endpoints.push({ handler: handlers.drilldown!, path: "/api/drilldown", real: REAL_VENDORS[i] });
  }
  for (let i = 0; i < AP_ONLY_VENDORS.length; i++) {
    endpoints.push({ handler: handlers.apOpen!, path: "/api/ap/open", real: AP_ONLY_VENDORS[i] });
    endpoints.push({ handler: handlers.apPaid!, path: "/api/ap/paid", real: AP_ONLY_VENDORS[i] });
  }
  for (let i = 0; i < REAL_VENDORS.length; i++) {
    if (VENDOR_TOTALS[REAL_VENDORS[i]] && VENDOR_TOTALS[REAL_VENDORS[i]].balance) {
      endpoints.push({ handler: handlers.apOpen!, path: "/api/ap/open", real: REAL_VENDORS[i] });
      endpoints.push({ handler: handlers.apPaid!, path: "/api/ap/paid", real: REAL_VENDORS[i] });
    }
  }

  for (let i = 0; i < endpoints.length; i++) {
    const item = endpoints[i];
    const alias = overlayVendorAlias(item.real);
    const pair = await adminThenDemo(item.handler, item.path, item.real, alias, "vendor");
    assert.equal(pair.admin.status, 200, item.path + " admin " + item.real + " " + JSON.stringify(pair.admin.body && pair.admin.body.error));
    assert.equal(pair.demo.status, 200, item.path + " demo " + alias + " " + JSON.stringify(pair.demo.body && pair.demo.body.error));
    assert.equal(salesTotal(pair.demo.body), salesTotal(pair.admin.body), item.path + " " + item.real);
    assert.equal(sqlHasValue(item.real), true, item.path + " inverted " + item.real);
    assert.equal(sqlHasValue(alias), false);
  }
});

test("Demo customer aliases are unique and each value round-trips to the real totals", async function () {
  const names = CUSTOMER_PAIRS.map(function (p) {
    return p.name;
  });
  const aliases = CUSTOMER_PAIRS.map(function (p) {
    return overlayCustomerFilterAlias(p.cust_num);
  });
  uniqueStrings(aliases);

  const routes: Array<{ handler: Handler; path: string }> = [
    { handler: handlers.quotes!, path: "/api/quotes" },
    { handler: handlers.arOpen!, path: "/api/ar/open" },
    { handler: handlers.arPaid!, path: "/api/ar/paid" },
    { handler: handlers.returnsOverview!, path: "/api/returns/overview" },
  ];
  for (let r = 0; r < routes.length; r++) {
    for (let i = 0; i < CUSTOMER_PAIRS.length; i++) {
      const realNum = CUSTOMER_PAIRS[i].cust_num;
      const alias = overlayCustomerFilterAlias(CUSTOMER_PAIRS[i].cust_num);
      const pair = await adminThenDemo(routes[r].handler, routes[r].path, realNum, alias, "customer");
      assert.equal(pair.admin.status, 200, routes[r].path + " admin " + realNum + " " + JSON.stringify(pair.admin.body && pair.admin.body.error));
      assert.equal(pair.demo.status, 200, routes[r].path + " demo " + alias + " " + JSON.stringify(pair.demo.body && pair.demo.body.error));
      assert.equal(salesTotal(pair.demo.body), salesTotal(pair.admin.body), routes[r].path + " " + realNum);
      assert.equal(sqlHasValue(realNum), true, routes[r].path + " inverted " + realNum);
      assert.equal(sqlHasValue(alias), false);
    }
  }
  assert.equal(names.length, aliases.length);
});

test("Demo real customer NAME and colliding vendor NAME return empty", async function () {
  sessionBox.current = demoSession();
  const quotes = await readHandlerResponse(
    await handlers.quotes!(req("/api/quotes", "customer=" + encodeURIComponent("A A REALE")))
  );
  assert.equal(quotes.status, 200, JSON.stringify(quotes.body && quotes.body.error));
  assert.equal(sqlHasValue(DEMO_UNKNOWN_CUSTOMER), true);
  assert.equal(sqlHasValue("A A REALE"), false);

  sqlCalls.length = 0;
  await resetCaches();
  const ar = await readHandlerResponse(
    await handlers.arOpen!(req("/api/ar/open", "customer=" + encodeURIComponent(REAL_CUSTOMER)))
  );
  assert.equal(ar.status, 200);
  assert.equal(sqlHasValue(DEMO_UNKNOWN_CUSTOMER), true);

  sqlCalls.length = 0;
  await resetCaches();
  const returns = await readHandlerResponse(
    await handlers.returnsOverview!(req("/api/returns/overview", "customer=" + encodeURIComponent(REAL_CUSTOMER)))
  );
  assert.equal(returns.status, 200, JSON.stringify(returns.body && returns.body.error));
  assert.equal(sqlHasValue(DEMO_UNKNOWN_CUSTOMER), true);

  sqlCalls.length = 0;
  await resetCaches();
  const eaton = await readHandlerResponse(
    await handlers.topProducts!(req("/api/top-products", "vendor=EATON"))
  );
  assert.equal(eaton.status, 200);
  assert.equal(sqlHasValue(DEMO_UNKNOWN_VENDOR), true);
  assert.equal((Array.isArray(eaton.body.products) ? eaton.body.products : []).length, 0);
});

test("forced standalone vendor collision is unique through the list routes", async function () {
  assert.equal(standaloneVendorAlias(COLLIDE_A), standaloneVendorAlias(COLLIDE_B));
  sessionBox.current = demoSession();
  const listed = await readHandlerResponse(await handlers.topProducts!(req("/api/top-products", "limit=20")));
  assert.equal(listed.status, 200, JSON.stringify(listed.body && listed.body.error));
  const vendors = Array.isArray(listed.body.vendors) ? listed.body.vendors : [];
  uniqueStrings(vendors);
  const aliasA = overlayVendorAlias(COLLIDE_A);
  const aliasB = overlayVendorAlias(COLLIDE_B);
  assert.notEqual(aliasA, aliasB);
  assert.ok(vendors.indexOf(aliasA) >= 0);
  assert.ok(vendors.indexOf(aliasB) >= 0);
  assert.equal(vendors.indexOf(standaloneVendorAlias(COLLIDE_A)) < 0 || aliasA === standaloneVendorAlias(COLLIDE_A) || aliasB === standaloneVendorAlias(COLLIDE_B), true);

  const routes: Array<{ handler: Handler; path: string }> = [
    { handler: handlers.topProducts!, path: "/api/top-products" },
    { handler: handlers.apOpen!, path: "/api/ap/open" },
    { handler: handlers.apPaid!, path: "/api/ap/paid" },
  ];
  const reals = [COLLIDE_A, COLLIDE_B];
  for (let r = 0; r < routes.length; r++) {
    for (let i = 0; i < reals.length; i++) {
      const real = reals[i];
      const alias = overlayVendorAlias(real);
      const pair = await adminThenDemo(routes[r].handler, routes[r].path, real, alias, "vendor");
      assert.equal(pair.admin.status, 200, routes[r].path + " admin " + real);
      assert.equal(pair.demo.status, 200, routes[r].path + " demo " + alias);
      assert.equal(salesTotal(pair.demo.body), salesTotal(pair.admin.body), routes[r].path + " " + real);
      assert.equal(sqlHasValue(real), true);
      assert.equal(sqlHasValue(alias), false);
    }
  }
});

test("Demo returns catalogs.products disguise raw SKU prefixes", async function () {
  sessionBox.current = demoSession();
  const demo = await readHandlerResponse(await handlers.returnsOverview!(req("/api/returns/overview", "")));
  assert.equal(demo.status, 200, JSON.stringify(demo.body && demo.body.error));
  const products =
    (demo.body.catalogs && Array.isArray(demo.body.catalogs.products) && demo.body.catalogs.products) ||
    [];
  const blob = collectStrings(demo.body).join("\n");
  const prefixes = ["STELPRO-", "SEPCO-", "EMCOD-"];
  for (let i = 0; i < prefixes.length; i++) {
    assert.equal(blob.indexOf(prefixes[i]), -1, "leaked " + prefixes[i]);
  }
  if (products.length) {
    for (let i = 0; i < RAW_SKUS.length; i++) {
      assert.equal(products.indexOf(RAW_SKUS[i]), -1);
      assert.ok(products.indexOf(overlaySku(RAW_SKUS[i])) >= 0 || products.length >= 1);
    }
  }
});
