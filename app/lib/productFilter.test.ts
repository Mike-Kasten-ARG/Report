import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { SALESMAN_NONE_SENTINEL } from "./auth/userTypes";
import { mergeProductParams } from "./inventoryQuery";
import { parseOpenOrderQuery } from "./openOrderQuery";
import { parseYearMonth } from "./parseYearMonth";
import { parseReturnsQuery } from "./returnsQuery";
import {
  PRODUCT_TENANT_MISMATCH,
  clearProductFilterParams,
  parseProductFilter,
  parseProductFilterFromRequest,
  parseProductToken,
  product360SkuHrefsAllowed,
  resolveProductCompanyTag,
  sidebarTenantFromSearch,
} from "./productFilter";

const REP = { mode: "forced" as const, userType: "salesman" as const, assignedCodes: ["CT", "H"] };

function read(path: string) {
  return readFileSync(path, "utf8");
}

test("parseProductFilter reads product or prod and skips empty/all", function () {
  assert.deepEqual(parseProductFilter(new URLSearchParams("")), { product: null, productTenant: "" });
  assert.deepEqual(parseProductFilter(new URLSearchParams("product=all")), { product: null, productTenant: "" });
  assert.deepEqual(parseProductFilter(new URLSearchParams("product=BX122")), {
    product: "BX122",
    productTenant: "",
  });
  assert.deepEqual(parseProductFilter(new URLSearchParams("prod=BX122")), {
    product: "BX122",
    productTenant: "",
  });
  assert.deepEqual(parseProductFilter(new URLSearchParams("product=cpg:BX122")), {
    product: "BX122",
    productTenant: "cpg",
  });
  assert.deepEqual(parseProductFilter(new URLSearchParams("product=bf:BX122")), {
    product: "BX122",
    productTenant: "bf",
  });
  assert.equal(
    parseProductFilterFromRequest(new Request("http://local/invoice-dash/margin?product=BX122")).product,
    "BX122"
  );
  assert.deepEqual(parseProductToken("yb:BX122"), { product: "BX122", productTenant: "yb" });
  assert.deepEqual(parseProductToken("YB:BX122"), { product: "BX122", productTenant: "YB" });
  assert.deepEqual(parseProductToken("BX122"), { product: "BX122", productTenant: "" });
  assert.deepEqual(parseProductFilter(new URLSearchParams("product=YB%3ABX122")), {
    product: "BX122",
    productTenant: "YB",
  });
});

test("resolveProductCompanyTag matches tags case-insensitively and never widens a mismatch", function () {
  assert.equal(resolveProductCompanyTag("yb", "yb"), "yb");
  assert.equal(resolveProductCompanyTag("yb", "YB"), "yb");
  assert.equal(resolveProductCompanyTag("yb", ""), "yb");
  assert.equal(resolveProductCompanyTag("yb", null), "yb");
  assert.equal(resolveProductCompanyTag(null, "YB"), "yb");
  assert.equal(resolveProductCompanyTag("all", "yb"), "yb");
  assert.equal(resolveProductCompanyTag(null, ""), null);
  assert.equal(resolveProductCompanyTag("yb", "cpg"), PRODUCT_TENANT_MISMATCH);
  assert.equal(resolveProductCompanyTag("yb", "CPG"), PRODUCT_TENANT_MISMATCH);
  assert.notEqual(PRODUCT_TENANT_MISMATCH, "yb");
  assert.notEqual(PRODUCT_TENANT_MISMATCH, "cpg");
  assert.notEqual(PRODUCT_TENANT_MISMATCH, null);
  assert.equal(product360SkuHrefsAllowed("yb", "yb"), true);
  assert.equal(product360SkuHrefsAllowed("yb", "YB"), true);
  assert.equal(product360SkuHrefsAllowed("yb", ""), true);
  assert.equal(product360SkuHrefsAllowed("yb", "cpg"), false);
});

test("inventory and returns parse a tenant-qualified SKU down to the code", function () {
  assert.deepEqual(mergeProductParams([], "yb:BX122"), ["BX122"]);
  assert.deepEqual(mergeProductParams(["cpg:BX122"], null), ["BX122"]);
  const returns = parseReturnsQuery(new Request("http://local/returns-dash/products?product=yb:BX122"));
  assert.equal(returns.product, "BX122");
});

test("sidebarTenantFromSearch uses a tag:SKU tenant when the URL is All", function () {
  assert.equal(sidebarTenantFromSearch({ urlTenant: "all", productTenant: "yb" }), "yb");
  assert.equal(sidebarTenantFromSearch({ urlTenant: "", productTenant: "yb" }), "yb");
  assert.equal(sidebarTenantFromSearch({ urlTenant: "all", productTenant: "" }), "all");
  assert.equal(sidebarTenantFromSearch({ urlTenant: "cpg", productTenant: "yb" }), "cpg");
});

test("clearProductFilterParams drops product and prod", function () {
  const params = new URLSearchParams("product=BX122&prod=OLD&year=2026");
  clearProductFilterParams(params);
  assert.equal(params.get("product"), null);
  assert.equal(params.get("prod"), null);
  assert.equal(params.get("year"), "2026");
});

test("margin and orders destinations apply a bare SKU in All without a tenant lock", function () {
  const margin = parseYearMonth(new Request("http://local/invoice-dash/margin?product=BX122&tenant=all"));
  assert.equal(margin.product, "BX122");
  assert.equal(margin.productTenant, "");
  assert.equal(margin.salesman, null);

  const orders = parseOpenOrderQuery(new Request("http://local/api/open-orders?product=BX122&tenant=all"));
  assert.equal(orders.product, "BX122");
  assert.equal(orders.productTenant, "");
  assert.equal(orders.salesman, null);

  const cpgOnly = parseYearMonth(new Request("http://local/invoice-dash/margin?product=cpg:BX122&tenant=all"));
  assert.equal(cpgOnly.product, "BX122");
  assert.equal(cpgOnly.productTenant, "cpg");
  const bfOnly = parseOpenOrderQuery(new Request("http://local/api/open-orders?product=bf:BX122&tenant=all"));
  assert.equal(bfOnly.product, "BX122");
  assert.equal(bfOnly.productTenant, "bf");
});

test("rep lock still intersects salesman on top of the SKU filter", function () {
  const mine = parseYearMonth(new Request("http://local/invoice-dash/margin?product=BX122"), undefined, REP);
  assert.equal(mine.product, "BX122");
  assert.equal(mine.salesman, "CT,H");

  const picked = parseYearMonth(
    new Request("http://local/invoice-dash/margin?product=BX122&salesman=H"),
    undefined,
    REP
  );
  assert.equal(picked.product, "BX122");
  assert.equal(picked.salesman, "H");

  const foreign = parseOpenOrderQuery(
    new Request("http://local/api/open-orders?product=BX122&salesman=76"),
    REP
  );
  assert.equal(foreign.product, "BX122");
  assert.equal(foreign.salesman, SALESMAN_NONE_SENTINEL);
});

test("SKU open-order drill rows use line dollars, not header totals", function () {
  const drill = read("app/lib/loadOpenOrderDrilldown.ts");
  const firstBoAt = drill.indexOf("WITH bo AS");
  const secondBoAt = drill.indexOf("WITH bo AS", firstBoAt + 1);
  const headerQuery = drill.slice(secondBoAt);
  assert.match(headerQuery, /d\."GP\.DOLLARS"/);
  assert.match(headerQuery, /as open_gp/);
  assert.match(headerQuery, /WHEN \$\{product\}::text IS NOT NULL THEN COALESCE\(bo\.open_mdse, 0\)/);
  assert.match(headerQuery, /WHEN \$\{product\}::text IS NOT NULL THEN COALESCE\(bo\.open_gp, 0\)/);
  assert.match(headerQuery, /h\.open_amt/);
  assert.match(headerQuery, /h\.gp_dollar/);
});

test("SKU open-order KPIs and state map use line dollars, not header totals", function () {
  const src = read("app/api/open-orders/route.ts");
  assert.match(src, /d\."GP\.DOLLARS"/);
  assert.match(src, /as open_gp/);
  assert.match(src, /WHEN \$\{product\}::text IS NOT NULL THEN COALESCE\(bo\.open_mdse, 0\)/);
  assert.match(src, /WHEN \$\{product\}::text IS NOT NULL THEN COALESCE\(bo\.open_gp, 0\)/);
  assert.match(
    src,
    /SELECT 'state', state, COUNT\(\*\)::numeric, COALESCE\(SUM\(order_amt\), 0\), COALESCE\(SUM\(order_amt\), 0\), COALESCE\(SUM\(gp\), 0\)/
  );
  assert.match(src, /h\.open_amt/);
  assert.match(src, /h\.gp_dollar/);
});

test("open-order drill first query requires open qty when a SKU is set", function () {
  const drill = read("app/lib/loadOpenOrderDrilldown.ts");
  const firstBoAt = drill.indexOf("WITH bo AS");
  const secondBoAt = drill.indexOf("WITH bo AS", firstBoAt + 1);
  const firstBo = drill.slice(firstBoAt, secondBoAt);
  assert.match(firstBo, /QTY\.OPEN/);
  assert.match(firstBo, /> 0/);
  assert.ok((drill.match(/QTY\.OPEN[\s\S]{0,160}> 0/g) || []).length >= 2);
});

test("Product 360 href builders and both destinations read the product filter", function () {
  const builders = read("app/lib/mikes360/productDrillHref.ts");
  const load = read("app/lib/mikes360/product360.ts");
  const marginPage = read("app/invoice-dash/margin/page.tsx");
  const ordersPage = read("app/open-order-dash/orders/page.tsx");
  const invoiceHook = read("app/lib/useInvoiceQuery.ts");
  const orderHook = read("app/lib/useOpenOrderQuery.ts");
  const marginApi = read("app/api/invoice/margin/route.ts");
  const ordersApi = read("app/api/open-orders/route.ts");
  const chip = read("app/components/ProductFilterChip.tsx");
  const sidebar = read("app/components/Sidebar.tsx");

  assert.match(builders, /export function product360MarginHref/);
  assert.match(builders, /export function product360OrdersHref/);
  assert.match(load, /product360MarginHref\(filters, hrefSku/);
  assert.match(load, /product360OrdersHref\(filters, hrefSku\)/);
  assert.match(load, /product360InventoryHref\(filters, hrefSku/);
  assert.match(load, /product360ReturnsHref\(filters, hrefSku\)/);
  assert.match(load, /const hrefSku = displayProduct \|\| product/);
  assert.match(load, /parseProductToken/);
  assert.match(load, /resolveProductCompanyTag/);
  assert.match(read("app/mikes-360/product/page.tsx"), /parseProductFilter\(searchParams\)/);
  assert.match(read("app/api/mikes-360/product/route.ts"), /parseProductFilter\(searchParams\)/);
  assert.match(read("app/lib/askTools.ts"), /parseProductToken/);
  assert.match(read("app/lib/askTools.ts"), /productTenant: sku\.productTenant/);
  assert.match(invoiceHook, /searchParams.get\("product"\) \|\| searchParams.get\("prod"\)/);
  assert.match(invoiceHook, /params.set\("product", product\)/);
  assert.match(orderHook, /if \(base.product\) params.set\("product", base.product\)/);
  assert.match(marginPage, /ProductFilterChip/);
  assert.match(ordersPage, /ProductFilterChip/);
  assert.match(chip, /data-testid="product-filter-chip"/);
  assert.match(chip, /clearProductFilterParams/);
  assert.match(chip, /tenantDisplayLabel/);
  assert.match(chip, /parseProductFilter\(searchParams\)/);
  assert.doesNotMatch(chip, /decodeSkuParam|resolveDemoSkuFilter|applyDemoSkuDecode/);
  assert.match(sidebar, /sidebarTenantFromSearch/);
  assert.match(sidebar, /searchParams\.get\("product"\) \|\| searchParams\.get\("prod"\)/);
  assert.doesNotMatch(sidebar, /decodeSkuParam|resolveDemoSkuFilter|applyDemoSkuDecode/);
  assert.match(
    read("app/lib/loadOpenOrderDrilldown.ts"),
    /displayFilterLabel\(incomingQ\.product, product\)/
  );
  assert.match(marginApi, /\$\{product\}/);
  assert.match(marginApi, /LINE\.EXT/);
  assert.match(ordersApi, /\$\{product\}/);
  assert.match(ordersApi, /bo.order_num IS NOT NULL/);
});

test("YB:BX122 tenant tag matches case-insensitively in margin and orders SQL", function () {
  const parsed = parseProductFilter(new URLSearchParams("product=YB%3ABX122"));
  assert.equal(parsed.product, "BX122");
  assert.equal(parsed.productTenant, "YB");
  const margin = read("app/api/invoice/margin/route.ts");
  const orders = read("app/api/open-orders/route.ts");
  assert.match(margin, /LOWER\(TRIM\(d\.tenant_id::text\)\) = LOWER\(\$\{productTenant\}\)/);
  assert.match(orders, /LOWER\(TRIM\(d\.tenant_id::text\)\) = LOWER\(\$\{productTenant\}\)/);
  assert.doesNotMatch(margin, /OR TRIM\(d\.tenant_id::text\) = \$\{productTenant\}/);
  assert.doesNotMatch(orders, /OR TRIM\(d\.tenant_id::text\) = \$\{productTenant\}/);
});

test("sidebar nav keeps product= between margin and orders dashboards", function () {
  const sidebar = read("app/components/Sidebar.tsx");
  assert.match(sidebar, /path === "\/invoice-dash\/margin"/);
  assert.match(sidebar, /path === "\/open-order-dash\/orders"/);
  assert.match(sidebar, /params.set\("product", selectedProduct\)/);
  assert.match(sidebar, /selectedProduct/);
});
