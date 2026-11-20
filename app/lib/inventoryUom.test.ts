import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { formatMoney, formatWithUnit } from "./format/display";
import { buildCsvText } from "./export/tableExport";
import {
  applyUomRows,
  inferPricingUom,
  inventoryCostBasisNote,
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
  assert.equal(formatMoney(BX122.stockValue), "$57,897.99");
  assert.equal(inventoryCostBasisNote("M", "EA"), "cost per M");
  assert.equal(inventoryCostBasisNote("EA", "EA"), "");
  assert.equal(inventoryCostBasisNote("RL", "EA"), "cost per RL");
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

test("All inventory UOM map keeps per-tenant pricing for a shared SKU", function () {
  const map = {};
  applyUomRows(map, [
    { tenant: "bf", prod: "SKU-SHARE", stockUom: "EA", pricingUom: "M" },
    { tenant: "cpg", prod: "SKU-SHARE", stockUom: "EA", pricingUom: "C" },
  ]);
  assert.deepEqual(uomForProduct(map, "SKU-SHARE", undefined, "bf"), { stockUom: "EA", pricingUom: "M" });
  assert.deepEqual(uomForProduct(map, "SKU-SHARE", undefined, "cpg"), { stockUom: "EA", pricingUom: "C" });
  assert.notEqual(
    uomForProduct(map, "SKU-SHARE", undefined, "bf").pricingUom,
    uomForProduct(map, "SKU-SHARE", undefined, "cpg").pricingUom
  );
});

test("UOM lookup does not fall back to a SKU-only key from another tenant", function () {
  const map = {};
  applyUomRows(map, [{ tenant: "bf", prod: "SKU-SHARE", stockUom: "EA", pricingUom: "M" }]);
  assert.deepEqual(uomForProduct(map, "SKU-SHARE", undefined, "cpg"), { stockUom: "EA", pricingUom: "EA" });
  assert.deepEqual(uomForProduct(map, "SKU-SHARE"), { stockUom: "EA", pricingUom: "EA" });
});

test("empty-tenant UOM key stays distinct from a named tenant on the same SKU", function () {
  const map = {};
  applyUomRows(map, [
    { tenant: "", prod: "SKU-SHARE", stockUom: "EA", pricingUom: "M" },
    { tenant: "bf", prod: "SKU-SHARE", stockUom: "EA", pricingUom: "C" },
  ]);
  assert.deepEqual(uomForProduct(map, "SKU-SHARE"), { stockUom: "EA", pricingUom: "M" });
  assert.deepEqual(uomForProduct(map, "SKU-SHARE", undefined, ""), { stockUom: "EA", pricingUom: "M" });
  assert.deepEqual(uomForProduct(map, "SKU-SHARE", undefined, "bf"), { stockUom: "EA", pricingUom: "C" });
});

test("UOM tenant+SKU key is case-folded", function () {
  const map = {};
  applyUomRows(map, [{ tenant: "BF", prod: "Sku-Share", stockUom: "EA", pricingUom: "M" }]);
  assert.deepEqual(uomForProduct(map, "SKU-SHARE", undefined, "bf"), { stockUom: "EA", pricingUom: "M" });
  assert.deepEqual(uomForProduct(map, "sku-share", undefined, "Bf"), { stockUom: "EA", pricingUom: "M" });
});

test("stock-value CSV stays numeric and does not append a pricing unit", function () {
  const csv = buildCsvText({
    columns: [
      { key: "oh", label: "On hand", format: "number", uomKey: "stockUom" },
      { key: "value", label: "Stock value", format: "money", uomKey: "pricingUom" },
      { key: "unitCost", label: "Unit cost", format: "money", uomKey: "pricingUom" },
    ],
    rows: [{ oh: BX122.oh, value: BX122.stockValue, unitCost: BX122.unitCost, stockUom: "EA", pricingUom: "M" }],
  });
  assert.match(csv, /97250/);
  assert.match(csv, /57897\.9931/);
  assert.match(csv, /595\.3521/);
  assert.equal(csv.indexOf(" / M"), -1);
  assert.equal(csv.indexOf(" / EA"), -1);
  assert.equal(csv.indexOf("cost per"), -1);
});

test("inventory UOM SQL is read-only NTE with tenant equality and no product-master join", function () {
  const src = readFileSync(path.join(process.cwd(), "app/lib/inventoryUom.ts"), "utf8");
  assert.match(src, /FROM public\.nte_quotes_d d/);
  assert.match(src, /FROM public\.nte_so_d d/);
  assert.match(src, /d\.price_per_uom/);
  assert.match(src, /d\."PRICE\.PER\.UOM"/);
  assert.match(src, /d\.uom/);
  assert.match(src, /d\."UOM"/);
  assert.match(src, /TRIM\(d\.tenant_id::text\) = ANY\(\$\{tenantTags\}::text\[\]\)/);
  assert.match(src, /SELECT DISTINCT ON \(TRIM\(d\.tenant_id::text\), TRIM\(d\.prod\)\)/);
  assert.match(src, /SELECT DISTINCT ON \(TRIM\(d\.tenant_id::text\), TRIM\(d\."PROD"\)\)/);
  assert.equal(src.indexOf("ALTER"), -1);
  assert.equal(src.indexOf("UPDATE "), -1);
  assert.equal(src.indexOf("INSERT "), -1);
  assert.equal(src.indexOf("nte_product"), -1);
  assert.equal(src.indexOf("item_number"), -1);
  assert.equal(src.indexOf("JOIN public.nte_"), -1);
  assert.match(src, /catch\s*\{/);
  assert.match(src, /return \{\}/);
  assert.match(src, /function uomMapKey\([\s\S]*?return inventorySkuKey\(tenant, prod\)/);
  assert.doesNotMatch(src, /keyed \|\| map\[String\(prod/);
});
