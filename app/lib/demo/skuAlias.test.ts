import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "path";
import { afterEach, test } from "node:test";
import {
  overlayProductLineAlias,
  peekProductLineAliasMapBuildCountForTests,
  peekRememberedProductLineCandidates,
  rememberProductLineCandidates,
  resetProductLineAliasMapForTests,
} from "./productLineAlias";
import {
  DEMO_UNKNOWN_SKU,
  collectSkuPrefixes,
  decodeSkuParam,
  isDemoSkuAlias,
  overlaySkuAlias,
  resolveInformSku,
  splitDemoSku,
} from "./skuAlias";

const PRODUCT_LINES = ["3M", "AMAZON", "EATON", "EATON REBA"];
const NON_LINE_PREFIXES = ["KRALOY", "MCAL", "RACO"];
const PREFIXES = PRODUCT_LINES.concat(NON_LINE_PREFIXES);

afterEach(function () {
  resetProductLineAliasMapForTests();
});

test("SKU alias disguises the brand prefix and keeps the model remainder", function () {
  rememberProductLineCandidates("yb", PREFIXES);
  const alias = overlaySkuAlias("3M-1700-3/4X60FT", PREFIXES);
  assert.equal(alias.indexOf("3M"), -1);
  assert.ok(alias.startsWith(overlayProductLineAlias("3M")));
  assert.match(alias, /1700-3\/4X60FT$/);
  assert.equal(isDemoSkuAlias(alias), true);
  assert.equal(splitDemoSku(alias)?.rest, "-1700-3/4X60FT");
  assert.equal(overlaySkuAlias("KRALOY", PREFIXES), overlayProductLineAlias("KRALOY"));
  assert.equal(isDemoSkuAlias("ACU-1234"), false);
  assert.equal(overlaySkuAlias("ACU-1234", PREFIXES).indexOf("ACU"), -1);
});

test("Demo SKU invert is 1:1 from the disguised prefix set; real SKU is unknown", function () {
  const disguised = overlaySkuAlias("3M-1700-3/4X60FT", PREFIXES);
  assert.equal(resolveInformSku(disguised, PREFIXES), "3M-1700-3/4X60FT");
  assert.equal(resolveInformSku("3M-1700-3/4X60FT", PREFIXES), DEMO_UNKNOWN_SKU);
  assert.equal(resolveInformSku("KRALOY", PREFIXES), DEMO_UNKNOWN_SKU);
  assert.equal(decodeSkuParam(overlaySkuAlias("KRALOY", PREFIXES), PREFIXES), "KRALOY");
  assert.equal(resolveInformSku(disguised), disguised);
});

test("non-product-line brand prefix round-trips through the prefix reverse map", function () {
  const productLinesOnly = PRODUCT_LINES.slice();
  const kraloy = overlaySkuAlias("KRALOY-44", PREFIXES);
  assert.equal(kraloy.indexOf("KRALOY"), -1);
  assert.equal(resolveInformSku(kraloy, PREFIXES), "KRALOY-44");
  assert.equal(decodeSkuParam(kraloy, PREFIXES), "KRALOY-44");
  assert.equal(overlaySkuAlias(kraloy, PREFIXES), kraloy);
  assert.equal(resolveInformSku(kraloy, productLinesOnly), DEMO_UNKNOWN_SKU);
  assert.equal(resolveInformSku("KRALOY-44", PREFIXES), DEMO_UNKNOWN_SKU);
  const mcal = overlaySkuAlias("MCAL", PREFIXES);
  assert.equal(resolveInformSku(mcal, PREFIXES), "MCAL");
  const raco = overlaySkuAlias("RACO-900", PREFIXES);
  assert.equal(resolveInformSku(raco, PREFIXES), "RACO-900");
  const collected = collectSkuPrefixes(["KRALOY-44", "MCAL", "3M-1700-3/4X60FT"], ["AMAZON"]);
  assert.ok(collected.indexOf("KRALOY") >= 0);
  assert.ok(collected.indexOf("MCAL") >= 0);
  assert.ok(collected.indexOf("3M") >= 0);
  assert.ok(collected.indexOf("AMAZON") >= 0);
});

test("tag-prefixed Demo alias decodes and overlays without becoming unknown", function () {
  rememberProductLineCandidates("yb", PREFIXES);
  const alias = overlaySkuAlias("3M-1700-3/4X60FT", PREFIXES, "yb");
  assert.equal(isDemoSkuAlias(alias), true);
  assert.equal(resolveInformSku("yb:" + alias, PREFIXES), "yb:3M-1700-3/4X60FT");
  assert.equal(decodeSkuParam("yb:" + alias, PREFIXES), "yb:3M-1700-3/4X60FT");
  assert.equal(overlaySkuAlias("yb:" + alias, PREFIXES, "yb"), "yb:" + alias);
  assert.equal(overlaySkuAlias("yb:3M-1700-3/4X60FT", PREFIXES, "yb"), "yb:" + alias);
  assert.notEqual(resolveInformSku("yb:" + alias, PREFIXES), DEMO_UNKNOWN_SKU);
});

test("SKU alias map is built once per tenant, not once per SKU", function () {
  rememberProductLineCandidates("yb", PREFIXES);
  assert.equal(peekProductLineAliasMapBuildCountForTests(), 0);
  overlaySkuAlias("KRALOY-44", PREFIXES, "yb");
  overlaySkuAlias("MCAL", PREFIXES, "yb");
  overlaySkuAlias("RACO-900", PREFIXES, "yb");
  overlaySkuAlias("3M-1700-3/4X60FT", PREFIXES, "yb");
  assert.equal(peekProductLineAliasMapBuildCountForTests(), 1);
  overlaySkuAlias("KRALOY-44", PREFIXES, "acme");
  assert.equal(peekProductLineAliasMapBuildCountForTests(), 2);
});

test("remembered prefix list is per tenant, not one global", function () {
  rememberProductLineCandidates("yb", ["3M", "KRALOY"]);
  rememberProductLineCandidates("acme", ["AMAZON", "RACO"]);
  assert.deepEqual(peekRememberedProductLineCandidates("yb"), ["3M", "KRALOY"]);
  assert.deepEqual(peekRememberedProductLineCandidates("acme"), ["AMAZON", "RACO"]);
  assert.equal(peekRememberedProductLineCandidates("other"), null);
  rememberProductLineCandidates("yb", null);
  assert.equal(peekRememberedProductLineCandidates("yb"), null);
  assert.deepEqual(peekRememberedProductLineCandidates("acme"), ["AMAZON", "RACO"]);
});

test("skuAlias has no React.cache and uses the prefix reverse map", function () {
  const src = readFileSync(join(process.cwd(), "app/lib/demo/skuAlias.ts"), "utf8");
  assert.doesNotMatch(src, /React\.cache/);
  assert.doesNotMatch(src, /from ["']react["']/);
  assert.match(src, /overlayProductLineAliasForCandidates/);
  assert.match(src, /DEMO_UNKNOWN_SKU/);
  const pline = readFileSync(join(process.cwd(), "app/lib/demo/productLineAlias.ts"), "utf8");
  assert.match(pline, /productLineAliasMapsForCandidates/);
  assert.match(pline, /aliasMapsByTenant/);
  const identity = readFileSync(join(process.cwd(), "app/lib/demo/resolveIdentityFilter.ts"), "utf8");
  assert.match(identity, /loadSkuPrefixCandidates/);
  assert.match(identity, /skuPrefixCache/);
  const remembered = readFileSync(join(process.cwd(), "app/lib/demo/productLineAlias.ts"), "utf8");
  assert.match(remembered, /rememberedByTenant/);
  assert.match(remembered, /tenantRememberKey/);
});
