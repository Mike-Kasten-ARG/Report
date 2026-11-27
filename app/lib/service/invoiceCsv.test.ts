import assert from "node:assert/strict";
import { test } from "node:test";
import { csvCell, csvMoney, invoiceCsv, INVOICE_CSV_COLUMNS } from "./invoiceCsv";
import { invoiceDetailToCsv } from "./invoiceEmail";
import type { InvoiceDetailDto } from "./dView";

test("CSV columns are stable", function () {
  assert.deepEqual(INVOICE_CSV_COLUMNS.slice(), [
    "invoice_number",
    "invoice_date",
    "status",
    "customer_name",
    "customer_email",
    "job_number",
    "estimate_number",
    "option_name",
    "line_description",
    "qty",
    "line_amount",
    "line_taxable",
    "subtotal",
    "tax_rate",
    "tax",
    "total",
    "paid_total",
    "balance",
    "pending_sync",
  ]);
});

test("csvCell prefixes formula injection characters", function () {
  assert.equal(csvCell("=1+1"), "'=1+1");
  assert.equal(csvCell("+cmd"), "'+cmd");
  assert.equal(csvCell("-1+2"), "'-1+2");
  assert.equal(csvCell("@SUM(A1)"), "'@SUM(A1)");
  assert.equal(csvCell("ok"), "ok");
});

test("csvMoney formats cents", function () {
  assert.equal(csvMoney(1323.5), "1323.50");
  assert.equal(csvMoney(1323.555), "1323.56");
  assert.equal(csvMoney(-12), "-12.00");
});

test("invoice CSV quotes commas and keeps header first", function () {
  const csv = invoiceCsv([
    {
      invoice_number: "5518",
      invoice_date: "2026-06-15",
      status: "unpaid",
      customer_name: "Alvarez, Rosa",
      customer_email: "rosa@example.com",
      job_number: "1042",
      estimate_number: "3101",
      option_name: "Repair",
      line_description: "=HIDEME",
      qty: "1",
      line_amount: "89.00",
      line_taxable: "0.00",
      subtotal: "1234.00",
      tax_rate: "0.07",
      tax: "86.38",
      total: "1323.55",
      paid_total: "0.00",
      balance: "1323.55",
      pending_sync: "true",
    },
  ]);
  const lines = csv.trim().split("\n");
  assert.equal(lines[0], INVOICE_CSV_COLUMNS.join(","));
  assert.match(lines[1], /"Alvarez, Rosa"/);
  assert.match(lines[1], /'=HIDEME/);
});

test("invoiceDetailToCsv repeats header fields per line", function () {
  const invoice = {
    number: 5518,
    invoiceDate: "2026-06-15",
    status: "unpaid",
    customerName: "Rosa",
    customerEmail: "rosa@example.com",
    jobNumber: 1042,
    estimateNumber: 3101,
    optionName: "Repair",
    subtotal: 1234,
    taxRate: 0.07,
    tax: 86.38,
    total: 1323.55,
    paidTotal: 0,
    balance: 1323.55,
    pendingSync: true,
    lines: [
      { description: "Diag", qty: 1, amount: 89, taxable: 0 },
      { description: "Cap", qty: 1, amount: 165, taxable: 165 },
    ],
  } as InvoiceDetailDto;
  const csv = invoiceDetailToCsv(invoice);
  assert.equal(csv.trim().split("\n").length, 3);
  assert.match(csv, /1323.55/);
});
