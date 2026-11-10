import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { overlaySkuAlias, decodeSkuParam, resolveInformSku } from "../demo/skuAlias";
import { rememberProductLineCandidates, resetProductLineAliasMapForTests } from "../demo/productLineAlias";
import {
  PRODUCT_TENANT_MISMATCH,
  parseProductFilter,
  parseProductToken,
  product360SkuHrefsAllowed,
  resolveProductCompanyTag,
} from "../productFilter";
import { tenantQualifiedSku } from "./productDrillHref";
import { buildProduct360Brief } from "./productBrief";

function read(path: string) {
  return readFileSync(path, "utf8");
}

test("yb:BX122, YB:BX122, and BX122 all resolve to SKU BX122 scoped to tenant yb", function () {
  const tagged = parseProductFilter(new URLSearchParams("product=yb%3ABX122&tenant=yb"));
  const upper = parseProductFilter(new URLSearchParams("product=YB%3ABX122&tenant=yb"));
  const bare = parseProductFilter(new URLSearchParams("product=BX122&tenant=yb"));
  assert.equal(tagged.product, "BX122");
  assert.equal(upper.product, "BX122");
  assert.equal(bare.product, "BX122");
  assert.equal(resolveProductCompanyTag("yb", tagged.productTenant), "yb");
  assert.equal(resolveProductCompanyTag("yb", upper.productTenant), "yb");
  assert.equal(resolveProductCompanyTag("yb", bare.productTenant), "yb");
});

test("cpg:BX122 with tenant=yb narrows to the mismatch sentinel", function () {
  const parsed = parseProductToken("cpg:BX122");
  assert.equal(parsed.product, "BX122");
  assert.equal(parsed.productTenant, "cpg");
  assert.equal(resolveProductCompanyTag("yb", parsed.productTenant), PRODUCT_TENANT_MISMATCH);
  assert.equal(product360SkuHrefsAllowed("yb", parsed.productTenant), false);
});

test("tag mismatch emits no SKU-scoped action links and does not rewrite cpg: to yb:", function () {
  assert.equal(product360SkuHrefsAllowed("yb", "cpg"), false);
  const brief = buildProduct360Brief({
    name: "BX122",
    product: "BX122",
    productLine: "",
    priceGroup: "",
    vendor: "",
    letter: "—",
    ytd: 0,
    lytd: 0,
    growthPct: null,
    gp: 0,
    gpLy: 0,
    gpPct: null,
    invoices: 0,
    units: 0,
    customers: 0,
    inventoryValue: 0,
    onHand: null,
    gmroi: null,
    turns: null,
    shortValue: 0,
    shortQty: 0,
    returnSales: 0,
    returnPct: null,
    openOrderSales: 0,
    openOrders: 0,
    hrefs: {
      invoices: "",
      topProducts: "",
      margin: "",
      inventory: "",
      gmroi: "",
      shorts: "",
      returns: "",
      orders: "",
    },
  });
  assert.equal(brief.actions.length, 0);
  const blob = JSON.stringify(brief);
  assert.equal(blob.indexOf("yb:BX122"), -1);
  assert.equal(blob.indexOf("prod=yb"), -1);
  assert.equal(blob.indexOf("product=yb"), -1);
  const load = read("app/lib/mikes360/product360.ts");
  assert.match(load, /product360SkuHrefsAllowed\(opts\.companyTag, productTenant\)/);
});

test("emitted Product 360 hrefs stay tenant-qualified", function () {
  assert.equal(tenantQualifiedSku({ tenant: "yb" }, "BX122"), "yb:BX122");
  assert.equal(tenantQualifiedSku({ tenant: "yb" }, "yb:BX122"), "yb:BX122");
  assert.equal(tenantQualifiedSku({ tenant: "yb" }, "YB:BX122"), "YB:BX122");
});

test("Demo tag-prefixed alias decodes to the warehouse SKU and never shows it as the alias", function () {
  rememberProductLineCandidates("yb", ["3M", "KRALOY"]);
  try {
    const alias = overlaySkuAlias("3M-1700-3/4X60FT", ["3M", "KRALOY"], "yb");
    assert.equal(alias.indexOf("3M"), -1);
    const tagged = parseProductToken("yb:" + alias);
    assert.equal(tagged.product, alias);
    assert.equal(tagged.productTenant, "yb");
    assert.equal(decodeSkuParam(tagged.product, ["3M", "KRALOY"]), "3M-1700-3/4X60FT");
    assert.equal(resolveInformSku("yb:" + alias, ["3M", "KRALOY"]), "yb:3M-1700-3/4X60FT");
    assert.notEqual(tagged.product, "3M-1700-3/4X60FT");
    assert.equal(decodeSkuParam("yb:" + alias), "yb:" + alias);
  } finally {
    resetProductLineAliasMapForTests();
  }
});

test("Product 360 page, route, loader, and get_product_360 parse tag:SKU", function () {
  const page = read("app/mikes-360/product/page.tsx");
  const route = read("app/api/mikes-360/product/route.ts");
  const load = read("app/lib/mikes360/product360.ts");
  const tools = read("app/lib/askTools.ts");
  assert.match(page, /parseProductFilter\(searchParams\)/);
  assert.match(page, /tenantQualifiedSku/);
  assert.match(page, /params.set\("product", productToken\)/);
  assert.match(route, /parseProductFilter\(searchParams\)/);
  assert.match(route, /productTenant: skuFilter\.productTenant/);
  assert.doesNotMatch(route, /resolveDemoSkuFilter/);
  assert.match(load, /parseProductToken\(opts\.product\)/);
  assert.match(load, /resolveProductCompanyTag\(opts\.companyTag, productTenant\)/);
  assert.match(load, /product360SkuHrefsAllowed\(opts\.companyTag, productTenant\)/);
  assert.match(load, /resolveDemoSkuFilter\(rawSku/);
  assert.match(load, /displayFilterLabel\(incomingSku \|\| rawSku, null\)/);
  assert.doesNotMatch(load, /displayFilterLabel\([^)]+, product\)/);
  assert.match(tools, /scopedProductFilter/);
  assert.match(tools, /parseProductToken\(raw\)/);
  assert.match(tools, /productTenant: sku\.productTenant/);
  assert.match(tools, /askProductHrefParam\(scoped\)/);
});
