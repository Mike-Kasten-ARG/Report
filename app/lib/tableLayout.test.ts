import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { inventoryStickyKeys, stickyColumnOffsets, tableColumnMinWidthPx } from "./tableLayout";

function read(rel: string) {
  return readFileSync(path.join(process.cwd(), rel), "utf8");
}

test("inventory detail columns keep readable min widths and sticky product + warehouse", function () {
  const keys = ["prod", "warehouse", "unitCost", "oh", "value", "demandRule"];
  assert.deepEqual(inventoryStickyKeys(keys), ["prod", "warehouse"]);
  assert.deepEqual(inventoryStickyKeys(["prod", "warehouses", "oh"]), ["prod", "warehouses"]);
  assert.ok(tableColumnMinWidthPx("prod", "Product") >= 120);
  assert.ok(tableColumnMinWidthPx("warehouse", "Warehouse") >= 100);
  assert.ok(tableColumnMinWidthPx("unitCost", "Unit cost") >= 140);
  assert.ok(tableColumnMinWidthPx("oh", "On hand") >= 120);
  const widths: Record<string, number> = {};
  for (let i = 0; i < keys.length; i++) widths[keys[i]] = tableColumnMinWidthPx(keys[i], keys[i]);
  const offsets = stickyColumnOffsets(keys, ["prod", "warehouse"], widths);
  assert.equal(offsets.prod, 0);
  assert.equal(offsets.warehouse, widths.prod);
});

test("inventory raw table opts into horizontal scroll instead of table-fixed squeeze", function () {
  const table = read("app/components/DataTable.tsx");
  const raw = read("app/components/RawDataPage.tsx");
  const drill = read("app/lib/loadInventoryDrilldown.ts");
  assert.match(table, /scrollLayout/);
  assert.match(table, /stickyKeys/);
  assert.match(table, /tableColumnMinWidthPx/);
  assert.match(table, /overflow-auto table-scroll/);
  assert.match(raw, /inventoryStickyKeys/);
  assert.match(raw, /scrollLayout=\{scrollLayout\}/);
  assert.match(raw, /formatWithUnit/);
  assert.match(raw, /hintKey: col.hintKey/);
  assert.match(drill, /uomKey: "pricingUom"/);
  assert.match(drill, /uomKey: "stockUom"/);
  assert.match(drill, /hintKey: "costBasis"/);
  assert.match(drill, /key: "value", label: "Stock value", format: "money", hintKey: "costBasis"/);
  assert.equal(drill.indexOf('key: "value", label: "Stock value", format: "money", uomKey:'), -1);
  assert.match(table, /hintKey/);
  assert.match(table, /ml-1 text-\[10px\] font-normal text-m-text-muted/);
  const exportSrc = read("app/lib/export/tableExport.ts");
  assert.equal(exportSrc.indexOf("formatWithUnit"), -1);
  assert.match(drill, /loadInventoryUomMap/);
  assert.match(drill, /resolveDemoInventoryQuery/);
  assert.match(drill, /displayFilterLabel/);
  assert.match(table, /min-w-full/);
  assert.equal(raw.indexOf("tenant-scope"), -1);
  assert.equal(drill.indexOf("app/lib/tenant-scope"), -1);
  assert.equal(drill.indexOf("/api/ops/backorders"), -1);
  assert.equal(drill.indexOf("users.ts"), -1);
});

test("inventory pages label on-hand as On hand, not OH", function () {
  const shorts = read("app/inventory-dash/shorts/page.tsx");
  const overview = read("app/inventory-dash/overview/page.tsx");
  const lib = read("app/lib/inventoryLib.ts");
  assert.match(shorts, /key: "oh", label: "On hand"/);
  assert.equal(shorts.indexOf('label: "OH"'), -1);
  assert.match(overview, /subtitle="Sum of warehouse On hand"/);
  assert.equal(overview.indexOf("warehouse OH"), -1);
  assert.match(lib, /0 weeks \(zero On hand\)/);
  assert.equal(lib.indexOf("zero OH"), -1);
});
