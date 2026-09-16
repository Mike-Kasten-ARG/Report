import test from "node:test";
import assert from "node:assert/strict";
import { buildCollectionLetterPdf, letterPdfFilename } from "./letterPdf";
import { resolveLetterType } from "./letterTypes";
import type { LetterInvoice } from "./loadLetterInvoices";

function invoice(partial: Partial<LetterInvoice>): LetterInvoice {
  return {
    invoiceId: "INV-1",
    customerId: "C1",
    customerName: "Acme Electric",
    shipto: "100 Main",
    branch: "DAL",
    salesman: "Pat",
    terms: "Net 30",
    invoiceDate: "2026-08-01",
    dueDate: "2026-09-01",
    balance: 1250.5,
    totalAmount: 1250.5,
    daysPastDue: 15,
    found: true,
    ...partial,
  };
}

test("letter PDF filename uses template key", function () {
  const type = resolveLetterType("past-due")!;
  assert.equal(letterPdfFilename(type, "2026-09-16"), "collections-past-due-2026-09-16.pdf");
});

test("print pack is a multi-page PDF with one page per invoice", function () {
  const type = resolveLetterType("reminder")!;
  const pdf = buildCollectionLetterPdf({
    type: type,
    invoices: [invoice({ invoiceId: "A" }), invoice({ invoiceId: "B", customerName: "Beta" })],
    asOf: "2026-09-16",
    tenantName: "Demo Co",
  });
  const text = pdf.toString("latin1");
  assert.equal(text.slice(0, 8), "%PDF-1.4");
  assert.equal(text.indexOf("%%EOF") >= 0, true);
  assert.equal(/\/Count 2\b/.test(text), true);
  assert.equal(text.indexOf("MCubed Collections") >= 0, true);
  assert.equal(text.indexOf("Invoice A") >= 0, true);
  assert.equal(text.indexOf("Invoice B") >= 0, true);
  assert.equal(text.indexOf("not emailed") >= 0, true);
});

test("print pack uses live master template text", function () {
  const type = resolveLetterType("reminder")!;
  const pdf = buildCollectionLetterPdf({
    type: type,
    template: {
      id: type.id,
      name: type.name,
      key: type.key,
      subject: "LIVE-MASTER-SUBJECT {invoiceId}",
      greeting: "Hello AP,",
      paragraphs: ["LIVE-MASTER-BODY pay {balance} for {invoiceId}."],
      closing: "Regards",
    },
    invoices: [invoice({ invoiceId: "LIVE-99", balance: 42 })],
    asOf: "2026-09-16",
  });
  const text = pdf.toString("latin1");
  assert.equal(text.indexOf("LIVE-MASTER-SUBJECT LIVE-99") >= 0, true);
  assert.equal(text.indexOf("LIVE-MASTER-BODY") >= 0, true);
});

test("final notice PDF still prints when the AR row is missing", function () {
  const type = resolveLetterType("final-notice")!;
  const pdf = buildCollectionLetterPdf({
    type: type,
    invoices: [invoice({ invoiceId: "MISSING", found: false, balance: 0, customerName: "Unknown" })],
    asOf: "2026-09-16",
  });
  const text = pdf.toString("latin1");
  assert.equal(text.indexOf("Final notice") >= 0, true);
  assert.equal(text.indexOf("MISSING") >= 0, true);
});
