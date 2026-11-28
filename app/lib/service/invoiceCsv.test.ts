import assert from "node:assert/strict";
import { test } from "node:test";
import { csvCell, csvMoney, csvTextCell, invoiceCsv, INVOICE_CSV_COLUMNS, INVOICE_CSV_TEXT_COLUMNS } from "./invoiceCsv";
import { invoiceDetailToCsv } from "./invoiceEmail";
import type { InvoiceDetailDto } from "./dView";

function sampleRow(overrides: Partial<Record<string, string>> = {}) {
  return {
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
    ...overrides,
  };
}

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

test("N-E3: every TEXT CSV column is formula-guarded; money columns are not", function () {
  assert.deepEqual(INVOICE_CSV_TEXT_COLUMNS.slice(), [
    "invoice_date",
    "status",
    "customer_name",
    "customer_email",
    "option_name",
    "line_description",
    "pending_sync",
  ]);
  const dangerous = sampleRow();
  for (let i = 0; i < INVOICE_CSV_TEXT_COLUMNS.length; i++) {
    const col = INVOICE_CSV_TEXT_COLUMNS[i];
    dangerous[col] = "=CMD" + i;
  }
  dangerous.line_amount = "-126.65";
  dangerous.tax_rate = "0.07";
  const csv = invoiceCsv([dangerous]);
  const body = csv.trim().split("\n")[1];
  for (let i = 0; i < INVOICE_CSV_TEXT_COLUMNS.length; i++) {
    assert.match(body, new RegExp("'=CMD" + i));
  }
  assert.match(body, /(?<!')-126\.65/);
  assert.equal(body.includes("'0.07"), false);
});

test("csvTextCell prefixes formula and leading space/LF; csvCell does not", function () {
  assert.equal(csvTextCell("=1+1"), "'=1+1");
  assert.equal(csvTextCell("+cmd"), "'+cmd");
  assert.equal(csvTextCell("-1+2"), "'-1+2");
  assert.equal(csvTextCell("@SUM(A1)"), "'@SUM(A1)");
  assert.equal(csvTextCell(" hideme"), "' hideme");
  assert.equal(csvTextCell("\nhideme"), "\"'\nhideme\"");
  assert.equal(csvTextCell("ok"), "ok");
  assert.equal(csvCell("-126.65"), "-126.65");
  assert.equal(csvCell("=1+1"), "=1+1");
});

test("csvMoney formats cents including negatives", function () {
  assert.equal(csvMoney(1323.5), "1323.50");
  assert.equal(csvMoney(1323.555), "1323.56");
  assert.equal(csvMoney(-12), "-12.00");
  assert.equal(csvMoney(-126.65), "-126.65");
});

test("invoice CSV quotes commas, guards text only, and keeps negative amounts", function () {
  const csv = invoiceCsv([
    sampleRow({
      line_amount: "-126.65",
      total: "-126.65",
      balance: "-126.65",
    }),
  ]);
  const lines = csv.trim().split("\n");
  assert.equal(lines[0], INVOICE_CSV_COLUMNS.join(","));
  assert.match(lines[1], /"Alvarez, Rosa"/);
  assert.match(lines[1], /'=HIDEME/);
  assert.match(lines[1], /(?<!')-126\.65/);
  assert.equal(lines[1].includes("'-126.65"), false);
});

test("EM3: quotes inside text cells are doubled", function () {
  const csv = invoiceCsv([sampleRow({ line_description: 'He said "go"', customer_name: 'Alvarez, "Rosa"' })]);
  assert.match(csv, /"He said ""go"""/);
  assert.match(csv, /"Alvarez, ""Rosa"""/);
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
      { description: "Cap", qty: 1, amount: -126.65, taxable: -126.65 },
    ],
  } as InvoiceDetailDto;
  const csv = invoiceDetailToCsv(invoice);
  assert.equal(csv.trim().split("\n").length, 3);
  assert.match(csv, /1323.55/);
  assert.match(csv, /(?<!')-126\.65/);
});
