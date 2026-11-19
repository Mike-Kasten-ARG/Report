import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import {
  backorderStickyKeys,
  inventoryStickyKeys,
  isBackorderWideTable,
  measureTableTextPx,
  stickyColumnOffsets,
  TABLE_STICKY_EDGE_SHADOW,
  tableColumnFitWidthPx,
  tableColumnMinWidthPx,
  tableFixedCellClass,
  tableScrollCellClass,
  tableStickyEdgeStyle,
  tableStickyFillClass,
} from "./tableLayout";

function read(rel: string) {
  return readFileSync(path.join(process.cwd(), rel), "utf8");
}

test("inventory detail columns keep readable min widths and sticky product + warehouse", function () {
  const keys = ["prod", "warehouse", "unitCost", "oh", "value", "demandRule"];
  assert.deepEqual(inventoryStickyKeys(keys), ["prod", "warehouse"]);
  assert.deepEqual(inventoryStickyKeys(["prod", "warehouses", "oh"]), ["prod", "warehouses"]);
  assert.deepEqual(inventoryStickyKeys(["tenant", "prod", "warehouse"]), ["tenant", "prod", "warehouse"]);
  assert.deepEqual(inventoryStickyKeys(["tenantLabel", "prod", "warehouse"]), ["tenantLabel", "prod", "warehouse"]);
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
  assert.match(table, /tableColumnFitWidthPx/);
  assert.match(table, /tableScrollCellClass/);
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
  assert.match(table, /table-wide/);
  assert.equal(raw.indexOf("tenant-scope"), -1);
  assert.equal(drill.indexOf("app/lib/tenant-scope"), -1);
  assert.equal(drill.indexOf("/api/ops/backorders"), -1);
  assert.equal(drill.indexOf("users.ts"), -1);
});

test("inventory sticky cells use the card token without the bg-m-card shadow class", function () {
  const table = read("app/components/DataTable.tsx");
  const start = table.indexOf("function cellLayout");
  const layout = table.slice(start, table.indexOf("return (", start));
  assert.match(layout, /stickyBg = wide \? ["']bg-\[rgb\(var\(--m-card\)\)\] ["'] : ["']bg-m-card ["']/);
  assert.match(layout, /tableStickyEdgeStyle\(wide,/);
  assert.match(layout, /tableStickyFillClass\(wide,/);
  assert.match(layout, /columnClass\(role, extra, wide, !!col\.minWidth\)/);
  assert.match(layout, /boxShadow: edgeStyle\.boxShadow/);
  assert.match(layout, /: ["']bg-m-card ["']/);
  assert.equal(layout.indexOf("rgba(255,255,255"), -1);
  assert.deepEqual(tableStickyEdgeStyle(false, true), {});
  assert.deepEqual(tableStickyEdgeStyle(true, false), {});
  assert.deepEqual(tableStickyEdgeStyle(true, true), { boxShadow: TABLE_STICKY_EDGE_SHADOW });
  assert.match(TABLE_STICKY_EDGE_SHADOW, /^inset -1px 0 0 rgb\(var\(--m-border\)\)$/);
  assert.equal(tableStickyFillClass(false, true, false), "");
  assert.equal(tableStickyFillClass(true, false, false), "");
  assert.equal(tableStickyFillClass(true, true, true), "");
  assert.equal(tableStickyFillClass(true, true, false), "dt-sticky-fill");
  const css = read("app/globals.css");
  assert.equal(css.indexOf("dt-sticky-edge"), -1);
  assert.match(css, /html\[data-theme="light"\][\s\S]*td\.dt-sticky-fill[\s\S]*--table-stripe/);
  assert.match(css, /tr:nth-child\(even\):hover td\.dt-sticky-fill/);
  assert.match(css, /color-mix\(in srgb, rgb\(var\(--m-accent\)\) 6%, rgb\(var\(--m-card\)\)\)/);
  assert.doesNotMatch(css, /even\):hover td\.dt-sticky-fill[\s\S]{0,80}--table-stripe/);
  assert.doesNotMatch(css, /html\[data-theme="dark"\][^{]*dt-sticky-fill/);
});

test("inventory scroll layout applies no truncate or ellipsis classes", function () {
  assert.equal(tableScrollCellClass("name").indexOf("truncate"), -1);
  assert.equal(tableScrollCellClass("money").indexOf("truncate"), -1);
  assert.equal(tableScrollCellClass("text").indexOf("ellipsis"), -1);
  assert.equal(tableScrollCellClass("name").indexOf("overflow-hidden"), -1);
  assert.match(tableScrollCellClass("name"), /overflow-visible/);
  assert.match(tableScrollCellClass("money"), /whitespace-nowrap/);
  assert.match(tableFixedCellClass("name"), /truncate/);
  const table = read("app/components/DataTable.tsx");
  const columnClass = table.slice(table.indexOf("function columnClass"), table.indexOf("export default function DataTable"));
  assert.match(columnClass, /scrollLayout \? tableScrollCellClass\(role\) : tableFixedCellClass\(role\)/);
  assert.match(columnClass, /fit && !scrollLayout/);
  assert.equal(columnClass.indexOf("truncate"), -1);
  const sku = "3M-1700-3/4X60FT-EXTRA";
  assert.ok(tableColumnFitWidthPx("prod", "Product", [sku]) >= measureTableTextPx(sku));
  assert.ok(tableColumnFitWidthPx("demandRule", "Demand rule", ["Variable Demand"]) >= measureTableTextPx("Demand rule ↑"));
  assert.ok(tableColumnFitWidthPx("value", "Stock value", ["$57,897.99 cost per M"]) >= measureTableTextPx("$57,897.99 cost per M"));
});

test("backorder drill table opts into wide layout with no truncate or ellipsis", function () {
  const keys = ["orderNum", "ordDate", "customer", "prod", "qtyOrd", "qtyOpen", "qtyBo", "openMdse", "status"];
  assert.deepEqual(backorderStickyKeys(keys), ["orderNum", "prod"]);
  assert.deepEqual(backorderStickyKeys(["prod", "status"]), ["prod"]);
  assert.deepEqual(backorderStickyKeys(["customer", "status"]), []);
  assert.equal(isBackorderWideTable({ dash: "orders", bo: "1", grain: "lines" }), true);
  assert.equal(isBackorderWideTable({ dash: "orders", bo: "true", grain: "lines" }), true);
  assert.equal(isBackorderWideTable({ dash: "orders", bo: "1", metric: "lines" }), true);
  assert.equal(isBackorderWideTable({ dash: "orders", bo: "" }), false);
  assert.equal(isBackorderWideTable({ dash: "orders" }), false);
  assert.equal(isBackorderWideTable({ dash: "quotes", bo: "1", grain: "lines" }), false);
  assert.equal(isBackorderWideTable({ dash: "inventory", bo: "1", grain: "lines" }), false);
  assert.equal(isBackorderWideTable(null), false);

  const sku = "3M-1700-3/4X60FT-EXTRA";
  assert.ok(tableColumnMinWidthPx("prod", "Product") >= 120);
  assert.ok(tableColumnMinWidthPx("openMdse", "BO $") >= 120);
  assert.ok(tableColumnMinWidthPx("qtyBo", "Backordered quantity") >= 160);
  assert.ok(tableColumnMinWidthPx("status", "Status") >= 120);
  assert.ok(tableColumnFitWidthPx("prod", "Product", [sku]) >= measureTableTextPx(sku));
  assert.ok(tableColumnFitWidthPx("openMdse", "BO $", ["$12,345.67"]) >= measureTableTextPx("BO $ ↑"));
  assert.ok(tableColumnFitWidthPx("qtyBo", "Backordered quantity", ["1,250"]) >= measureTableTextPx("Backordered quantity ↑"));
  assert.ok(tableColumnFitWidthPx("qtyOrd", "Qty Ord", ["12,500"]) >= measureTableTextPx("Qty Ord ↑"));
  assert.ok(tableColumnFitWidthPx("status", "Status", ["Back Order"]) >= measureTableTextPx("Back Order"));
  assert.ok(tableColumnFitWidthPx("status", "Status", ["Back Order"]) >= measureTableTextPx("Status ↑"));
  assert.equal(tableScrollCellClass("name").indexOf("truncate"), -1);
  assert.equal(tableScrollCellClass("money").indexOf("truncate"), -1);
  assert.equal(tableScrollCellClass("text").indexOf("ellipsis"), -1);
  assert.equal(tableScrollCellClass("name").indexOf("overflow-hidden"), -1);

  const raw = read("app/components/RawDataPage.tsx");
  const table = read("app/components/DataTable.tsx");
  const drill = read("app/lib/loadOpenOrderDrilldown.ts");
  const page = read("app/open-order-dash/backorders/page.tsx");
  assert.match(raw, /isBackorderWideTable/);
  assert.match(raw, /backorderStickyKeys/);
  assert.match(raw, /scrollLayout=\{scrollLayout\}/);
  assert.match(raw, /data\?\.dash === ["']inventory["'] \|\| isBackorderWideTable/);
  assert.match(raw, /grain: data\?\.grain/);
  assert.equal(raw.indexOf('searchParams.get("bo")'), -1);
  assert.match(raw, /formatDateColumn/);
  assert.match(raw, /datetimeEtColumnProps/);
  assert.match(table, /tableScrollCellClass/);
  assert.match(table, /tableStickyEdgeStyle/);
  assert.match(table, /table-wide/);
  assert.match(drill, /bo: backorderLines/);
  assert.match(drill, /amountLabel: boMode \? "BO \$" : "Open Merchandise \$"/);
  assert.equal(page.indexOf("scrollLayout"), -1);
  assert.equal(page.indexOf("stickyKeys"), -1);
  assert.equal(raw.indexOf("tenant-scope"), -1);
  assert.equal(raw.indexOf("app/lib/tenant-scope"), -1);
  assert.equal(raw.indexOf("/api/ops/backorders"), -1);
  assert.equal(raw.indexOf("users.ts"), -1);
  assert.equal(drill.indexOf("app/lib/tenant-scope"), -1);
  assert.equal(drill.indexOf("/api/ops/backorders"), -1);
  assert.match(tableFixedCellClass("name"), /truncate/);
});

test("headers-level backorder drill opts into wide layout with no truncate", function () {
  const headerKeys = ["orderNum", "ordDate", "custNum", "customer", "salesman", "branch", "warehouse", "status"];
  assert.equal(isBackorderWideTable({ dash: "orders", bo: "1", grain: "headers" }), true);
  assert.equal(isBackorderWideTable({ dash: "orders", bo: "true", grain: "headers" }), true);
  assert.equal(isBackorderWideTable({ dash: "orders", bo: "1", grain: "headers", metric: "openOrders" }), true);
  assert.equal(isBackorderWideTable({ dash: "orders", bo: "1", grain: "headers", metric: "lines" }), true);
  assert.equal(isBackorderWideTable({ dash: "orders", bo: "1" }), false);
  assert.equal(isBackorderWideTable({ dash: "orders", bo: "1", metric: "openOrders" }), false);
  assert.equal(isBackorderWideTable({ dash: "orders", bo: "1", grain: "lines" }), true);

  assert.deepEqual(backorderStickyKeys(headerKeys), ["orderNum", "customer"]);
  assert.deepEqual(backorderStickyKeys(["orderNum", "ordDate", "status"]), ["orderNum"]);
  assert.ok(tableColumnMinWidthPx("orderNum", "Order #") >= 112);
  assert.ok(tableColumnMinWidthPx("customer", "Customer") >= 176);
  assert.ok(tableColumnFitWidthPx("customer", "Customer", ["ACME INDUSTRIAL SUPPLY CO"]) >= measureTableTextPx("ACME INDUSTRIAL SUPPLY CO"));
  assert.ok(tableColumnFitWidthPx("orderNum", "Order #", ["12345678"]) >= measureTableTextPx("Order # ↑"));
  assert.equal(tableScrollCellClass("name").indexOf("truncate"), -1);
  assert.equal(tableScrollCellClass("text").indexOf("ellipsis"), -1);
  assert.equal(tableScrollCellClass("name").indexOf("overflow-hidden"), -1);
  assert.match(tableScrollCellClass("name"), /overflow-visible/);
  assert.match(tableFixedCellClass("name"), /truncate/);

  const raw = read("app/components/RawDataPage.tsx");
  const table = read("app/components/DataTable.tsx");
  const drill = read("app/lib/loadOpenOrderDrilldown.ts");
  assert.equal(raw.indexOf('searchParams.get("bo")'), -1);
  assert.match(raw, /grain: data\?\.grain/);
  assert.match(raw, /bo: data\?\.bo/);
  assert.match(raw, /isBackorderWideTable/);
  assert.match(raw, /backorderStickyKeys/);
  assert.match(raw, /scrollLayout=\{scrollLayout\}/);
  assert.match(raw, /data\?\.dash === ["']inventory["'] \|\| isBackorderWideTable/);
  assert.match(table, /tableScrollCellClass/);
  assert.match(table, /tableStickyEdgeStyle/);
  assert.match(table, /tableStickyFillClass/);
  assert.match(table, /table-wide/);
  assert.equal(tableStickyFillClass(true, true, false), "dt-sticky-fill");
  assert.deepEqual(tableStickyEdgeStyle(true, true), { boxShadow: TABLE_STICKY_EDGE_SHADOW });
  const headersReturn = drill.indexOf('subtitle: filters.length ? filters.join(" · ") : "Open order headers"');
  assert.ok(headersReturn >= 0);
  const headersSlice = drill.slice(headersReturn, headersReturn + 400);
  assert.match(headersSlice, /bo: backorderLines/);
  assert.match(headersSlice, /grain,/);
  const linesReturn = drill.indexOf('boMode ? "Live backorder line items" : "Open order line items"');
  assert.ok(linesReturn >= 0);
  assert.match(drill.slice(linesReturn, linesReturn + 250), /bo: backorderLines/);
});

test("headers-level backorder subtitle says Backorder orders; line-level keeps Backorder lines", function () {
  const drill = read("app/lib/loadOpenOrderDrilldown.ts");
  assert.match(
    drill,
    /dash === ["']orders["'] && grain === ["']headers["'] \? ["']Backorder orders["'] : ["']Backorder lines["']/
  );
  assert.match(drill, /filters\.push\([\s\S]*Backorder orders[\s\S]*Backorder lines/);
  assert.equal((drill.match(/"Backorder lines"/g) || []).length >= 2, true);
  assert.match(drill, /boMode[\s\S]{0,80}\? "Backorder lines"/);
  assert.match(drill, /: "Open order lines"/);
  assert.match(drill, /boMode \? "Live backorder line items" : "Open order line items"/);
  const filterPush = drill.slice(drill.indexOf("if (backorderLines)"), drill.indexOf("if (dash === \"orders\")"));
  assert.match(filterPush, /Backorder orders/);
  assert.match(filterPush, /Backorder lines/);
  assert.doesNotMatch(filterPush, /filters\.push\(["']Backorder lines["']\)/);
});

test("non-backorder drills stay table-fixed and keep their subtitles", function () {
  assert.equal(isBackorderWideTable({ dash: "orders", grain: "headers" }), false);
  assert.equal(isBackorderWideTable({ dash: "orders", grain: "lines" }), false);
  assert.equal(isBackorderWideTable({ dash: "quotes", bo: "1", grain: "headers" }), false);
  assert.equal(isBackorderWideTable({ dash: "quotes", bo: "1", grain: "lines" }), false);
  assert.equal(isBackorderWideTable({ dash: "inventory", bo: "1", grain: "headers" }), false);
  assert.equal(isBackorderWideTable({ dash: "orders", bo: "" }), false);
  assert.equal(isBackorderWideTable({ dash: "orders" }), false);
  assert.equal(isBackorderWideTable(null), false);

  const drill = read("app/lib/loadOpenOrderDrilldown.ts");
  const raw = read("app/components/RawDataPage.tsx");
  assert.match(drill, /subtitle: filters\.length \? filters\.join\(" · "\) : "Open order headers"/);
  assert.match(drill, /subtitle: filters\.length \? filters\.join\(" · "\) : "Quote headers"/);
  assert.match(drill, /subtitle: filters\.length \? filters\.join\(" · "\) : "Quote line items"/);
  assert.match(drill, /: "Open order line items"/);
  assert.equal(raw.indexOf('searchParams.get("bo")'), -1);
  assert.match(raw, /data\?\.dash === ["']inventory["'] \|\| isBackorderWideTable/);
});

test("AP paid drilldown uses wide scroll so Applied $ and Check $ headers stay readable", function () {
  const raw = read("app/components/RawDataPage.tsx");
  const drill = read("app/lib/loadApDrilldown.ts");
  const scrollStart = raw.indexOf("const scrollLayout");
  const scroll = raw.slice(scrollStart, raw.indexOf(";", scrollStart) + 1);
  assert.match(scroll, /data\?\.dash === ["']ap-paid["']/);
  assert.match(raw, /scrollLayout=\{scrollLayout\}/);
  assert.match(raw, /minWidth: col\.minWidth/);
  assert.match(drill, /key: "paid", label: "Applied \$", format: "money", minWidth:/);
  assert.match(drill, /key: "checkAmount", label: "Check \$", format: "money", minWidth:/);
  assert.ok(tableColumnMinWidthPx("paid", "Applied $") >= 148);
  assert.ok(tableColumnMinWidthPx("checkAmount", "Check $") >= 148);
  assert.ok(tableColumnMinWidthPx("paid", "Applied $") >= measureTableTextPx("Applied $ ↑"));
  assert.ok(tableColumnMinWidthPx("checkAmount", "Check $") >= measureTableTextPx("Check $ ↑"));
  assert.ok(tableColumnFitWidthPx("paid", "Applied $", ["$665.00"]) >= tableColumnMinWidthPx("paid", "Applied $"));
  assert.equal(tableScrollCellClass("money").indexOf("truncate"), -1);
  assert.equal(tableScrollCellClass("money").indexOf("ellipsis"), -1);
});
