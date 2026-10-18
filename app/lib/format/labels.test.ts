import assert from "node:assert/strict";
import { test } from "node:test";
import { fallbackFieldLabel, humanizeFieldLabel } from "./labels";

test("humanizeFieldLabel maps known warehouse keys", function () {
  assert.equal(humanizeFieldLabel("WRITER.NAME"), "Writer");
  assert.equal(humanizeFieldLabel("YEARMONTH"), "Month");
  assert.equal(humanizeFieldLabel("PRIMARY.VENDOR"), "Primary Vendor");
  assert.equal(humanizeFieldLabel("OVERALL.RANK"), "Overall Rank");
  assert.equal(humanizeFieldLabel("PROD.LINE"), "Product Line");
  assert.equal(humanizeFieldLabel("PROD#"), "Product");
  assert.equal(humanizeFieldLabel("WHSE"), "Warehouse");
  assert.equal(humanizeFieldLabel("YearMonth"), "Month");
  assert.equal(humanizeFieldLabel("QTY.BO"), "Qty Backordered");
  assert.equal(humanizeFieldLabel("QTY.SHP"), "Qty Shipped");
  assert.equal(humanizeFieldLabel("LINE.EXT"), "Line Amount / Sales");
  assert.equal(humanizeFieldLabel("LINE.NET.GP"), "Gross Profit");
  assert.equal(humanizeFieldLabel("LINE.NET.GP$"), "Gross Profit");
});

test("humanizeFieldLabel fallback title-cases dotted and snake keys", function () {
  assert.equal(fallbackFieldLabel("SHIP.VIA"), "Ship Via");
  assert.equal(humanizeFieldLabel("SHIP.VIA"), "Ship Via");
  assert.equal(humanizeFieldLabel("order_status"), "Order Status");
  assert.equal(humanizeFieldLabel("custName"), "Cust Name");
  assert.equal(humanizeFieldLabel(""), "");
});
