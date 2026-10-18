import test from "node:test";
import assert from "node:assert/strict";
import { displayCell, displayLabel, isBlankDisplay } from "./displayCell";

test("blank cells never show null/undefined/NaN literals", function () {
  assert.equal(displayCell(null), "—");
  assert.equal(displayCell(undefined), "—");
  assert.equal(displayCell("null"), "—");
  assert.equal(displayCell("undefined"), "—");
  assert.equal(displayCell("NaN"), "—");
  assert.equal(displayCell(""), "—");
  assert.equal(displayCell("Acme"), "Acme");
  assert.equal(displayCell(-12, "null"), "—");
  assert.equal(isBlankDisplay("undefined"), true);
  assert.equal(isBlankDisplay(0), false);
});

test("wrong/raw labels become human headers", function () {
  assert.equal(displayLabel(null, "cust_num"), "Account #");
  assert.equal(displayLabel("undefined", "slsman"), "Salesman");
  assert.equal(displayLabel("PROD#"), "Product");
  assert.equal(displayLabel("QTY.BO"), "Qty Backordered");
  assert.equal(displayLabel("WHSE"), "Warehouse");
  assert.equal(displayLabel("WRITER.NAME"), "Writer");
  assert.equal(displayLabel("YEARMONTH"), "Month");
  assert.equal(displayLabel("PRIMARY.VENDOR"), "Primary Vendor");
  assert.equal(displayLabel("OVERALL.RANK"), "Overall Rank");
  assert.equal(displayLabel("LINE.EXT"), "Line Amount / Sales");
  assert.equal(displayLabel("LINE.NET.GP"), "Gross Profit");
  assert.equal(displayLabel("QTY.SHP"), "Qty Shipped");
  assert.equal(displayLabel("Customer"), "Customer");
});
