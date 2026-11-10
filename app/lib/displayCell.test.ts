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
  assert.equal(displayLabel("QTY.BO"), "Backordered quantity");
  assert.equal(displayLabel("Qty BO"), "Backordered quantity");
  assert.equal(displayLabel("WHSE"), "Warehouse");
  assert.equal(displayLabel("WRITER.NAME"), "Writer");
  assert.equal(displayLabel("YEARMONTH"), "Month");
  assert.equal(displayLabel("PRIMARY.VENDOR"), "Primary vendor");
  assert.equal(displayLabel("OVERALL.RANK"), "Overall rank");
  assert.equal(displayLabel("LINE.EXT"), "Line sales");
  assert.equal(displayLabel("LINE.NET.GP"), "Gross profit");
  assert.equal(displayLabel("QTY.SHP"), "Shipped quantity");
  assert.equal(displayLabel("MDSE.AMT"), "Merchandise amount");
  assert.equal(displayLabel("INV.AMOUNT"), "Invoice amount");
  assert.equal(displayLabel("Customer"), "Customer");
});

test("already-plain acronym labels are not re-title-cased", function () {
  assert.equal(displayLabel("YTD GP", "ytdGp"), "YTD GP");
  assert.equal(displayLabel("AR", "ar"), "AR");
  assert.equal(displayLabel("LYTD"), "LYTD");
  assert.equal(displayLabel("SKU"), "SKU");
  assert.equal(displayLabel("UOM"), "UOM");
  assert.equal(displayLabel("PO"), "PO");
  assert.equal(displayLabel("OH"), "OH");
});
