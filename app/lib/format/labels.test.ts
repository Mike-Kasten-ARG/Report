import assert from "node:assert/strict";
import { test } from "node:test";
import { fallbackFieldLabel, humanizeFieldLabel, isKnownFieldKey, mappedFieldLabel } from "./labels";

test("humanizeFieldLabel maps known warehouse keys", function () {
  assert.equal(humanizeFieldLabel("WRITER.NAME"), "Writer");
  assert.equal(humanizeFieldLabel("YEARMONTH"), "Month");
  assert.equal(humanizeFieldLabel("PRIMARY.VENDOR"), "Primary vendor");
  assert.equal(humanizeFieldLabel("MAIN.VNAME"), "Vendor");
  assert.equal(humanizeFieldLabel("OVERALL.RANK"), "Overall rank");
  assert.equal(humanizeFieldLabel("PROD.LINE"), "Product line");
  assert.equal(humanizeFieldLabel("PROD#"), "Product");
  assert.equal(humanizeFieldLabel("PROD"), "Product");
  assert.equal(humanizeFieldLabel("PROD.DESC"), "Description");
  assert.equal(humanizeFieldLabel("WHSE"), "Warehouse");
  assert.equal(humanizeFieldLabel("YearMonth"), "Month");
  assert.equal(humanizeFieldLabel("QTY.BO"), "Backordered quantity");
  assert.equal(humanizeFieldLabel("QTY.SHP"), "Shipped quantity");
  assert.equal(humanizeFieldLabel("ORIG.ORD.QTY"), "Original order quantity");
  assert.equal(humanizeFieldLabel("LINE.EXT"), "Line sales");
  assert.equal(humanizeFieldLabel("LINE.NET.GP"), "Gross profit");
  assert.equal(humanizeFieldLabel("LINE.NET.GP$"), "Gross profit");
  assert.equal(humanizeFieldLabel("MDSE.AMT"), "Merchandise amount");
  assert.equal(humanizeFieldLabel("INV.AMOUNT"), "Invoice amount");
  assert.equal(humanizeFieldLabel("PRICE.GROUP"), "Price group");
  assert.equal(humanizeFieldLabel("SHIP.VIA"), "Ship via");
});

test("humanizeFieldLabel keeps known acronyms and maps snake/camel keys", function () {
  assert.equal(humanizeFieldLabel("ytd_gp"), "YTD GP");
  assert.equal(humanizeFieldLabel("LYTD"), "LYTD");
  assert.equal(humanizeFieldLabel("UOM"), "UOM");
  assert.equal(humanizeFieldLabel("SKU"), "SKU");
  assert.equal(humanizeFieldLabel("PO"), "PO");
  assert.equal(fallbackFieldLabel("OH"), "OH");
  assert.equal(fallbackFieldLabel("SO"), "SO");
  assert.equal(fallbackFieldLabel("ID"), "ID");
  assert.equal(fallbackFieldLabel("SHIP.VIA"), "Ship Via");
  assert.equal(humanizeFieldLabel("order_status"), "Order Status");
  assert.equal(humanizeFieldLabel("custName"), "Cust Name");
  assert.equal(humanizeFieldLabel(""), "");
});

test("field map lookup is shared and case-insensitive", function () {
  assert.equal(mappedFieldLabel("qty.bo"), "Backordered quantity");
  assert.equal(mappedFieldLabel("QTY_BO"), "Backordered quantity");
  assert.equal(mappedFieldLabel("qtybo"), "Backordered quantity");
  assert.equal(isKnownFieldKey("WHSE"), true);
  assert.equal(isKnownFieldKey("YTD GP"), false);
  assert.equal(isKnownFieldKey(""), false);
});
