import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { formatMoney, formatWithUnit } from "./format/display";
import {
  applyUomRows,
  inferPricingUom,
  normalizeUom,
  pricingUnitFactor,
  resolveInventoryUom,
  uomForProduct,
} from "./inventoryUom";

const BX122 = {
  prod: "BX122",
  oh: 97250,
  unitCost: 595.3521,
  stockValue: 57897.9931,
};

test("BX122 inventory identity is a per-1,000 (M) cost against EA quantity", function () {
  const factor = pricingUnitFactor("M");
  assert.equal(factor, 1000);
  const expected = (BX122.oh * BX122.unitCost) / 1000;
  assert.ok(Math.abs(expected - BX122.stockValue) < 0.01, "stock value should equal OH × cost / 1000");
  assert.equal(inferPricingUom(BX122.oh, BX122.stockValue, BX122.unitCost), "M");
  assert.equal(formatWithUnit(formatMoney(BX122.unitCost), "M"), "$595.35 / M");
  assert.equal(formatWithUnit("97,250", "EA"), "97,250 / EA");
  assert.equal(formatWithUnit(formatMoney(BX122.stockValue), "M"), "$57,897.99 / M");
});

test("normalize and resolve prefer Inform PRICE.PER.UOM over inferred EA", function () {
  assert.equal(normalizeUom("ea"), "EA");
  assert.equal(normalizeUom("each"), "EA");
  assert.equal(normalizeUom("m"), "M");
  const resolved = resolveInventoryUom({ stockUom: "EA", pricingUom: "M" }, BX122);
  assert.deepEqual(resolved, { stockUom: "EA", pricingUom: "M" });
  const inferredOnly = resolveInventoryUom(undefined, {
    oh: BX122.oh,
    value: BX122.stockValue,
    unitCost: BX122.unitCost,
  });
  assert.equal(inferredOnly.pricingUom, "M");
  assert.equal(inferredOnly.stockUom, "EA");
});

test("later SO rows fill missing pricing UOM without wiping a quote M", function () {
  const map = {};
  applyUomRows(map, [{ prod: "BX122", stockUom: "EA", pricingUom: "M" }]);
  applyUomRows(map, [{ prod: "BX122", stockUom: "EA", pricingUom: "" }]);
  assert.deepEqual(uomForProduct(map, "BX122", BX122), { stockUom: "EA", pricingUom: "M" });
});

test("inventory UOM SQL is read-only NTE with tenant equality and no product-master join", function () {
  const src = readFileSync(path.join(process.cwd(), "app/lib/inventoryUom.ts"), "utf8");
  assert.match(src, /FROM public\.nte_quotes_d d/);
  assert.match(src, /FROM public\.nte_so_d d/);
  assert.match(src, /d\.price_per_uom/);
  assert.match(src, /d\."PRICE\.PER\.UOM"/);
  assert.match(src, /d\.uom/);
  assert.match(src, /d\."UOM"/);
  assert.match(src, /TRIM\(d\.tenant_id::text\) = \$\{tag\}/);
  assert.equal(src.indexOf("ALTER"), -1);
  assert.equal(src.indexOf("UPDATE "), -1);
  assert.equal(src.indexOf("INSERT "), -1);
  assert.equal(src.indexOf("nte_product"), -1);
  assert.equal(src.indexOf("item_number"), -1);
  assert.equal(src.indexOf("JOIN public.nte_"), -1);
});
