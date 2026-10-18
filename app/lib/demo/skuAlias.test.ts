import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "path";
import { afterEach, test } from "node:test";
import { overlayProductLineAlias, rememberProductLineCandidates, resetProductLineAliasMapForTests } from "./productLineAlias";
import {
  DEMO_UNKNOWN_SKU,
  decodeSkuParam,
  isDemoSkuAlias,
  overlaySkuAlias,
  resolveInformSku,
  splitDemoSku,
} from "./skuAlias";

const CANDIDATES = ["3M", "AMAZON", "KRALOY", "MCAL", "RACO", "EATON", "EATON REBA"];

afterEach(function () {
  resetProductLineAliasMapForTests();
});

test("SKU alias disguises the brand prefix and keeps the model remainder", function () {
  rememberProductLineCandidates(CANDIDATES);
  const alias = overlaySkuAlias("3M-1700-3/4X60FT", CANDIDATES);
  assert.equal(alias.indexOf("3M"), -1);
  assert.ok(alias.startsWith(overlayProductLineAlias("3M")));
  assert.match(alias, /1700-3\/4X60FT$/);
  assert.equal(isDemoSkuAlias(alias), true);
  assert.equal(splitDemoSku(alias)?.rest, "-1700-3/4X60FT");
  assert.equal(overlaySkuAlias("KRALOY", CANDIDATES), overlayProductLineAlias("KRALOY"));
});

test("Demo SKU invert is 1:1 from candidates; real SKU is unknown", function () {
  const disguised = overlaySkuAlias("3M-1700-3/4X60FT", CANDIDATES);
  assert.equal(resolveInformSku(disguised, CANDIDATES), "3M-1700-3/4X60FT");
  assert.equal(resolveInformSku("3M-1700-3/4X60FT", CANDIDATES), DEMO_UNKNOWN_SKU);
  assert.equal(resolveInformSku("KRALOY", CANDIDATES), DEMO_UNKNOWN_SKU);
  assert.equal(decodeSkuParam(overlaySkuAlias("KRALOY", CANDIDATES), CANDIDATES), "KRALOY");
  assert.equal(resolveInformSku(disguised), disguised);
});

test("skuAlias has no React.cache and uses product-line aliases", function () {
  const src = readFileSync(join(process.cwd(), "app/lib/demo/skuAlias.ts"), "utf8");
  assert.doesNotMatch(src, /React\.cache/);
  assert.doesNotMatch(src, /from ["']react["']/);
  assert.match(src, /overlayProductLineAlias/);
  assert.match(src, /DEMO_UNKNOWN_SKU/);
});
