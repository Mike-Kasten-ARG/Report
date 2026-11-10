import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildCollectionLetterPdf, letterPdfFilename, letterSenderName } from "./letterPdf";
import { printPackTemplate, resolveLetterType, seedLetterMasters } from "./letterTypes";
import { COLLECTIONS_CUSTOMER_DISPLAY_NAME_SQL } from "./loadEligibleInvoices";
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

test("sender falls back from company name to tenant to MCubed Collections", function () {
  assert.equal(letterSenderName("Y&B", "Demo Co"), "Y&B");
  assert.equal(letterSenderName("", "Demo Co"), "Demo Co");
  assert.equal(letterSenderName("", ""), "MCubed Collections");
});

test("print pack is a multi-page PDF with one letter per customer", function () {
  const type = resolveLetterType("reminder")!;
  const master = seedLetterMasters()[0];
  const pdf = buildCollectionLetterPdf({
    type: type,
    template: printPackTemplate(type, master),
    invoices: [
      invoice({ invoiceId: "A", customerId: "C1" }),
      invoice({ invoiceId: "B", customerId: "C2", customerName: "Beta" }),
    ],
    asOf: "2026-09-16",
    tenantName: "Demo Co",
  });
  const text = pdf.toString("latin1");
  assert.equal(text.slice(0, 8), "%PDF-1.4");
  assert.equal(text.indexOf("%%EOF") >= 0, true);
  assert.equal(/\/Count 2\b/.test(text), true);
  assert.equal(text.indexOf("MCubed Collections") >= 0, true);
  assert.equal(text.indexOf("Invoice A") >= 0 || text.indexOf("(A)") >= 0, true);
  assert.equal(text.indexOf("A") >= 0, true);
  assert.equal(text.indexOf("B") >= 0, true);
  assert.equal(text.indexOf("not emailed") >= 0, true);
  assert.equal(text.indexOf("Letter Type Master") >= 0, true);
  assert.equal(text.indexOf("Amount due now") >= 0, true);
  assert.equal(text.indexOf("PLEASE REMIT") >= 0, true);
  assert.equal(text.indexOf("DUE / PROMISE") >= 0, true);
  assert.equal(text.indexOf("/Times-Roman") >= 0, true);
  assert.equal(text.indexOf("/Times-Bold") >= 0, true);
  assert.equal(text.indexOf("Page 1 of 2") >= 0, true);
});

test("same-customer invoices share one letter with a line table and totals", function () {
  const type = resolveLetterType("past-due")!;
  const master = seedLetterMasters()[1];
  const pdf = buildCollectionLetterPdf({
    type: type,
    template: printPackTemplate(type, master),
    invoices: [
      invoice({ invoiceId: "A", customerId: "C1", balance: 100 }),
      invoice({ invoiceId: "B", customerId: "C1", balance: 50, daysPastDue: 40 }),
    ],
    asOf: "2026-09-16",
  });
  const text = pdf.toString("latin1");
  assert.equal(/\/Count 1\b/.test(text), true);
  assert.equal(text.indexOf("A") >= 0, true);
  assert.equal(text.indexOf("B") >= 0, true);
  assert.equal(text.indexOf("Amount due now") >= 0, true);
  assert.equal(text.indexOf("$150.00") >= 0, true);
  assert.equal(text.indexOf("2 invoices") >= 0, true);
  assert.equal(text.indexOf("Days PD") >= 0, true);
});

test("print pack paginates every selected invoice — no 250 cap (1157-invoice case)", function () {
  const type = resolveLetterType("past-due")!;
  const master = seedLetterMasters()[1];
  const invoices: LetterInvoice[] = [];
  for (let i = 1; i <= 1157; i++) {
    const balance = i === 1 ? 10.25 : i === 1157 ? 20.5 : 1;
    invoices.push(
      invoice({
        invoiceId: "INV-" + String(i).padStart(4, "0"),
        customerId: "C-LARGE",
        customerName: "Large Account",
        balance: balance,
        daysPastDue: i,
      })
    );
  }
  const pdf = buildCollectionLetterPdf({
    type: type,
    template: printPackTemplate(type, master),
    invoices: invoices,
    asOf: "2026-09-20",
  });
  const text = pdf.toString("latin1");
  assert.equal(text.slice(0, 8), "%PDF-1.4");
  assert.equal(text.indexOf("%%EOF") >= 0, true);
  const countMatch = /\/Count (\d+)\b/.exec(text);
  assert.ok(countMatch);
  assert.ok(Number(countMatch[1]) >= 20, "1157 invoice rows must continue onto additional pages");
  assert.equal(text.indexOf("INV-0001") >= 0, true);
  assert.equal(text.indexOf("INV-0250") >= 0, true);
  assert.equal(text.indexOf("INV-0251") >= 0, true);
  assert.equal(text.indexOf("INV-1157") >= 0, true);
  assert.equal(text.indexOf("1,157 invoices") >= 0, true);
  assert.equal(text.indexOf("$1,185.75") >= 0, true);
  assert.equal(text.indexOf("1,157 invoices listed below") >= 0, true);
  assert.equal(text.indexOf("1,157 invoices listed above") >= 0, true);
  assert.equal(text.indexOf("first 250") >= 0, false);
  const headerHits = text.split("Days PD").length - 1;
  assert.ok(headerHits >= 2, "continued pages repeat the invoice table header");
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
  assert.equal(text.indexOf("Our records show") >= 0, false);
  assert.equal(text.indexOf("This is a final notice") >= 0, false);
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
  assert.equal(text.indexOf("A") >= 0, true);
  assert.equal(text.indexOf("B") >= 0, true);
  assert.equal(text.indexOf("/Subtype /Image") >= 0, false);
});

test("due/promise context prints open PTP notes", function () {
  const type = resolveLetterType("past-due")!;
  const pdf = buildCollectionLetterPdf({
    type: type,
    invoices: [invoice({ invoiceId: "PTP-1", customerId: "C1" })],
    asOf: "2026-09-18",
    promises: {
      "ptp-1": { followUpAt: "2026-09-22", status: "open", amount: 400, broken: false },
    },
  });
  const text = pdf.toString("latin1");
  assert.equal(text.indexOf("Promise to pay") >= 0, true);
  assert.equal(text.indexOf("Sep 22, 2026") >= 0, true);
  assert.equal(text.indexOf("$400.00") >= 0, true);
  assert.equal(text.indexOf("No promise to pay is on file") >= 0, false);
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
  assert.equal(text.indexOf("PLEASE REMIT") >= 0, true);
});

test("letter PDF recipient name uses customerName from the shared h.cust_nm path, not shipto", function () {
  const type = resolveLetterType("past-due")!;
  const master = seedLetterMasters().filter(function (row) {
    return row.key === "past-due";
  })[0];
  const pdf = buildCollectionLetterPdf({
    type: type,
    template: printPackTemplate(type, master),
    invoices: [
      invoice({
        invoiceId: "INV-189",
        customerId: "0000189",
        customerName: "M.R. ELECTRIC",
        shipto: "00000190",
      }),
    ],
    asOf: "2026-11-10",
  });
  const text = pdf.toString("latin1");
  assert.equal(text.indexOf("M.R. ELECTRIC") >= 0, true);
  assert.equal(text.indexOf("for M.R. ELECTRIC") >= 0, true);
  assert.equal(text.indexOf("Customer # 0000189") >= 0, true);

  const pdfSrc = readFileSync(join(process.cwd(), "app/lib/collections/letterPdf.ts"), "utf8");
  const letterLoad = readFileSync(join(process.cwd(), "app/lib/collections/loadLetterInvoices.ts"), "utf8");
  assert.equal(letterLoad.indexOf(COLLECTIONS_CUSTOMER_DISPLAY_NAME_SQL) >= 0, true);
  assert.equal(pdfSrc.indexOf("customerName: first.customerName || first.customerId || \"Customer\"") >= 0, true);
  assert.equal(pdfSrc.indexOf("const left = [values.customerName]") >= 0, true);
});
