import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildCollectionLetterPdf, letterPdfFilename } from "./letterPdf";
import { printPackTemplate, resolveLetterType, seedLetterMasters } from "./letterTypes";
import type { LetterInvoice } from "./loadLetterInvoices";
import type { LetterPdfLogo } from "./pdfImage";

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
  const master = seedLetterMasters()[0];
  const pdf = buildCollectionLetterPdf({
    type: type,
    template: printPackTemplate(type, master),
    invoices: [invoice({ invoiceId: "A" }), invoice({ invoiceId: "B", customerName: "Beta" })],
    asOf: "2026-09-16",
    tenantName: "Demo Co",
  });
  const text = pdf.toString("latin1");
  assert.equal(text.slice(0, 8), "%PDF-1.4");
  assert.equal(text.indexOf("%%EOF") >= 0, true);
  assert.equal(/\/Count 2\b/.test(text), true);
  assert.equal(text.indexOf("Demo Co") >= 0, true);
  assert.equal(text.indexOf("Ask Mike Collections") >= 0, true);
  assert.equal(text.indexOf("Invoice A") >= 0, true);
  assert.equal(text.indexOf("Invoice B") >= 0, true);
  assert.equal(text.indexOf("not emailed") >= 0, true);
  assert.equal(text.indexOf("Letter Type Master") >= 0, true);
  assert.equal(text.indexOf("AMOUNT DUE") >= 0, true);
  assert.equal(text.indexOf("PLEASE REMIT") >= 0, true);
  assert.equal(/ 0\.100 0\.180 0\.300 rg/.test(text) || text.indexOf("0.100 0.180 0.300 rg") >= 0, true);
  assert.equal(text.indexOf(" re\n") >= 0, true);
});

test("print pack uses live master template text", function () {
  const type = resolveLetterType("reminder")!;
  const pdf = buildCollectionLetterPdf({
    type: type,
    template: printPackTemplate(type, {
      subject: "LIVE-MASTER-SUBJECT {invoiceId}",
      greeting: "Hello AP,",
      paragraphs: ["LIVE-MASTER-BODY pay {balance} for {invoiceId}."],
      closing: "Regards",
    }),
    invoices: [invoice({ invoiceId: "LIVE-99", balance: 42 })],
    asOf: "2026-09-16",
  });
  const text = pdf.toString("latin1");
  assert.equal(text.indexOf("LIVE-MASTER-SUBJECT LIVE-99") >= 0, true);
  assert.equal(text.indexOf("LIVE-MASTER-BODY") >= 0, true);
  assert.equal(text.indexOf("friendly reminder") >= 0, false);
  assert.equal(text.indexOf("Letter Type Master") >= 0, true);
});

test("print pack does not use hardcoded seed body when master is missing", function () {
  const type = resolveLetterType("reminder")!;
  const pdf = buildCollectionLetterPdf({
    type: type,
    invoices: [invoice({ invoiceId: "NO-MASTER" })],
    asOf: "2026-09-16",
  });
  const text = pdf.toString("latin1");
  assert.equal(text.indexOf("NO-MASTER") >= 0, true);
  assert.equal(text.indexOf("Letter Type Master has no saved text") >= 0, true);
  assert.equal(text.indexOf("master text missing") >= 0, true);
  assert.equal(text.indexOf("friendly reminder") >= 0, false);
  assert.equal(text.indexOf("This is a final notice") >= 0, false);
});

test("custom letter type PDF prints master body only", function () {
  const type = { id: "legal-hold", name: "Legal hold", key: "legal-hold" };
  const pdf = buildCollectionLetterPdf({
    type: type,
    template: printPackTemplate(type, {
      subject: "Hold {invoiceId}",
      greeting: "Counsel,",
      paragraphs: ["LEGAL-HOLD-BODY keep {invoiceId}."],
      closing: "Legal",
    }),
    invoices: [invoice({ invoiceId: "H-1" })],
    asOf: "2026-09-16",
  });
  const text = pdf.toString("latin1");
  assert.equal(text.indexOf("LEGAL-HOLD-BODY keep H-1") >= 0, true);
  assert.equal(text.indexOf("friendly reminder") >= 0, false);
  assert.equal(text.indexOf("past due") >= 0, false);
});

test("letter PDF header embeds a customer logo XObject when present", function () {
  const type = resolveLetterType("reminder")!;
  const logo: LetterPdfLogo = {
    width: 20,
    height: 10,
    bytes: Buffer.from("FAKEJPEGDATA"),
    filter: "DCTDecode",
    colorSpace: "DeviceRGB",
  };
  const pdf = buildCollectionLetterPdf({
    type: type,
    invoices: [invoice({ invoiceId: "LOGO-1", customerId: "C1" })],
    asOf: "2026-09-17",
    logos: { C1: logo },
  });
  const text = pdf.toString("latin1");
  assert.equal(text.slice(0, 8), "%PDF-1.4");
  assert.equal(text.indexOf("/XObject") >= 0, true);
  assert.equal(text.indexOf("/ImC") >= 0, true);
  assert.equal(text.indexOf("/Subtype /Image") >= 0, true);
  assert.equal(text.indexOf("/DCTDecode") >= 0, true);
  assert.equal(text.indexOf("FAKEJPEGDATA") >= 0, true);
  assert.equal(text.indexOf("MCubed Collections") >= 0, true);
  assert.equal(text.indexOf("LOGO-1") >= 0, true);
});

test("letter PDF still prints when the customer has no logo", function () {
  const type = resolveLetterType("reminder")!;
  const pdf = buildCollectionLetterPdf({
    type: type,
    invoices: [invoice({ invoiceId: "NO-LOGO", customerId: "C9" })],
    asOf: "2026-09-17",
    logos: {},
  });
  const text = pdf.toString("latin1");
  assert.equal(text.indexOf("NO-LOGO") >= 0, true);
  assert.equal(text.indexOf("MCubed Collections") >= 0, true);
  assert.equal(text.indexOf("/Subtype /Image") >= 0, false);
  assert.equal(text.indexOf("/XObject") >= 0, false);
});

test("letter PDF header uses company sender and letterhead XObject", function () {
  const type = resolveLetterType("reminder")!;
  const letterhead: LetterPdfLogo = {
    width: 24,
    height: 12,
    bytes: Buffer.from("LETTERHEADJPEG"),
    filter: "DCTDecode",
    colorSpace: "DeviceRGB",
  };
  const pdf = buildCollectionLetterPdf({
    type: type,
    invoices: [invoice({ invoiceId: "HEAD-1", customerId: "C1" })],
    asOf: "2026-09-18",
    senderName: "Y&B",
    letterhead: letterhead,
  });
  const text = pdf.toString("latin1");
  assert.equal(text.indexOf("Y&B") >= 0, true);
  assert.equal(text.indexOf("MCubed Collections") >= 0, false);
  assert.equal(text.indexOf("/ImL") >= 0, true);
  assert.equal(text.indexOf("LETTERHEADJPEG") >= 0, true);
  assert.equal(text.indexOf("HEAD-1") >= 0, true);
});

test("company letterhead and customer logo can both embed on a page", function () {
  const type = resolveLetterType("reminder")!;
  const letterhead: LetterPdfLogo = {
    width: 24,
    height: 12,
    bytes: Buffer.from("COMPANYJPEG"),
    filter: "DCTDecode",
    colorSpace: "DeviceRGB",
  };
  const customer: LetterPdfLogo = {
    width: 20,
    height: 10,
    bytes: Buffer.from("CUSTOMERJPEG"),
    filter: "DCTDecode",
    colorSpace: "DeviceRGB",
  };
  const pdf = buildCollectionLetterPdf({
    type: type,
    invoices: [invoice({ invoiceId: "BOTH-1", customerId: "C1" })],
    asOf: "2026-09-18",
    senderName: "Y&B Electric",
    letterhead: letterhead,
    logos: { C1: customer },
  });
  const text = pdf.toString("latin1");
  assert.equal(text.indexOf("/ImL") >= 0, true);
  assert.equal(text.indexOf("/ImC") >= 0, true);
  assert.equal(text.indexOf("COMPANYJPEG") >= 0, true);
  assert.equal(text.indexOf("CUSTOMERJPEG") >= 0, true);
  assert.equal(text.indexOf("Y&B Electric") >= 0, true);
});

test("invalid logo for one customer does not block the print pack", function () {
  const type = resolveLetterType("past-due")!;
  const pdf = buildCollectionLetterPdf({
    type: type,
    invoices: [invoice({ invoiceId: "A", customerId: "C1" }), invoice({ invoiceId: "B", customerId: "C2" })],
    asOf: "2026-09-17",
    logos: { C1: null, C2: undefined },
  });
  const text = pdf.toString("latin1");
  assert.equal(text.indexOf("Invoice A") >= 0, true);
  assert.equal(text.indexOf("Invoice B") >= 0, true);
  assert.equal(text.indexOf("/Subtype /Image") >= 0, false);
});

test("final notice PDF still prints when the AR row is missing", function () {
  const type = resolveLetterType("final-notice")!;
  const master = seedLetterMasters().filter(function (row) {
    return row.key === "final-notice";
  })[0];
  const pdf = buildCollectionLetterPdf({
    type: type,
    template: printPackTemplate(type, master),
    invoices: [invoice({ invoiceId: "MISSING", found: false, balance: 0, customerName: "Unknown" })],
    asOf: "2026-09-16",
  });
  const text = pdf.toString("latin1");
  assert.equal(text.indexOf("Final notice") >= 0, true);
  assert.equal(text.indexOf("MISSING") >= 0, true);
  assert.equal(text.indexOf("Letter Type Master") >= 0, true);
});

test("print pack formats dates, table headers, and Ask Mike footer", function () {
  const type = resolveLetterType("past-due")!;
  const pdf = buildCollectionLetterPdf({
    type: type,
    template: printPackTemplate(type, seedLetterMasters()[1]),
    invoices: [invoice({ invoiceId: "T-9", daysPastDue: 15 })],
    asOf: "2026-09-18",
    senderName: "Y&B",
  });
  const text = pdf.toString("latin1");
  assert.equal(text.indexOf("September 18, 2026") >= 0, true);
  assert.equal(text.indexOf("August 1, 2026") >= 0, true);
  assert.equal(text.indexOf("INVOICE") >= 0, true);
  assert.equal(text.indexOf("PAST DUE") >= 0, true);
  assert.equal(text.indexOf("15 days") >= 0, true);
  assert.equal(text.indexOf("$1,250.50") >= 0, true);
  assert.equal(text.indexOf("Ask Mike Collections") >= 0, true);
  assert.equal(text.indexOf("Helvetica-Oblique") >= 0, true);
  assert.equal(text.indexOf("Y&B") >= 0, true);
});

test("long master body paginates without dropping invoice table", function () {
  const type = resolveLetterType("reminder")!;
  const long = new Array(24).fill("This paragraph keeps the collection letter flowing so the table can move to page two.");
  const pdf = buildCollectionLetterPdf({
    type: type,
    template: printPackTemplate(type, {
      subject: "Overflow {invoiceId}",
      greeting: "Hello,",
      paragraphs: long,
      closing: "Sincerely",
    }),
    invoices: [invoice({ invoiceId: "PAGE-2" })],
    asOf: "2026-09-18",
  });
  const text = pdf.toString("latin1");
  assert.equal(/\/Count [2-9]\b/.test(text), true);
  assert.equal(text.indexOf("PAGE-2") >= 0, true);
  assert.equal(text.indexOf("AMOUNT DUE") >= 0, true);
  assert.equal(text.indexOf("continued") >= 0, true);
});

test("letter layout stays on print-pack path and off Hermes / blast email / nte_*", function () {
  const root = process.cwd();
  const pdf = readFileSync(join(root, "app/lib/collections/letterPdf.ts"), "utf8");
  const route = readFileSync(join(root, "app/api/collections/letters/pdf/route.ts"), "utf8");
  const preview = readFileSync(join(root, "app/components/collections/LetterDocumentPreview.tsx"), "utf8");
  assert.match(pdf, /AMOUNT DUE/);
  assert.match(pdf, /PLEASE REMIT/);
  assert.match(preview, /letter-sheet/);
  assert.match(route, /buildCollectionLetterPdf/);
  assert.doesNotMatch(pdf, /Hermes/i);
  assert.doesNotMatch(pdf, /nte_/);
  assert.doesNotMatch(pdf, /blast/i);
  assert.doesNotMatch(route, /Hermes/i);
  assert.doesNotMatch(preview, /Hermes/i);
});
