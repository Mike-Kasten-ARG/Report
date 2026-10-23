import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildCollectionLetterPdf } from "./letterPdf";
import { printPackTemplate, resolveLetterType } from "./letterTypes";
import type { LetterInvoice } from "./loadLetterInvoices";
import {
  BLAST_CUSTOMER_MAX,
  applyCustomerHints,
  composeLetterBlastMail,
  groupBlastInvoicesByCustomer,
  groupLoadedInvoicesForBlast,
  isolateInvoicesForCustomer,
  isolateLoadedInvoices,
  isLetterBlastParseError,
  letterBlastPdfFilename,
  overrideForCustomer,
  packHasForeignInvoice,
  parseEmailOverrides,
  parseLetterBlastBody,
  selectedBlastPacksFromWorklist,
} from "./letterBlast";

function loaded(partial: Partial<LetterInvoice>): LetterInvoice {
  return {
    invoiceId: "INV-1",
    customerId: "C1",
    customerName: "Acme",
    shipto: "",
    branch: "",
    salesman: "",
    terms: "",
    invoiceDate: "2026-08-01",
    dueDate: "2026-09-01",
    balance: 100,
    totalAmount: 100,
    daysPastDue: 10,
    found: true,
    ...partial,
  };
}

test("groupBlastInvoicesByCustomer keeps each invoice on exactly one customer", function () {
  const packs = groupBlastInvoicesByCustomer([
    { invoiceId: "A", customerId: "C1", customerName: "Acme", balance: 10, invoiceDate: null, dueDate: null },
    { invoiceId: "B", customerId: "C2", customerName: "Beta", balance: 20, invoiceDate: null, dueDate: null },
    { invoiceId: "A", customerId: "C1", customerName: "Acme", balance: 10, invoiceDate: null, dueDate: null },
    { invoiceId: "C", customerId: "", customerName: "Ghost", balance: 1, invoiceDate: null, dueDate: null },
  ]);
  assert.equal(packs.length, 2);
  assert.deepEqual(packs[0].invoiceIds, ["A"]);
  assert.deepEqual(packs[1].invoiceIds, ["B"]);
  assert.equal(packHasForeignInvoice(packs[0]), false);
  assert.equal(packHasForeignInvoice(packs[1]), false);
});

test("isolateInvoicesForCustomer drops every other customer", function () {
  const mixed = [
    loaded({ invoiceId: "A", customerId: "C1", customerName: "Acme" }),
    loaded({ invoiceId: "B", customerId: "C2", customerName: "Beta" }),
  ];
  const onlyA = isolateLoadedInvoices(mixed, "C1");
  assert.deepEqual(
    onlyA.map(function (row) {
      return row.invoiceId;
    }),
    ["A"]
  );
  assert.equal(isolateInvoicesForCustomer(mixed, "").length, 0);
  const packs = groupLoadedInvoicesForBlast(mixed);
  assert.equal(packs.length, 2);
  assert.deepEqual(packs[0].invoiceIds, ["A"]);
  assert.deepEqual(packs[1].invoiceIds, ["B"]);
});

test("print pack built from an isolated pack cannot contain the other customer", function () {
  const type = resolveLetterType("reminder")!;
  const mixed = [
    loaded({ invoiceId: "INV-ACME", customerId: "C1", customerName: "Acme Electric" }),
    loaded({ invoiceId: "INV-BETA", customerId: "C2", customerName: "Beta Lighting" }),
  ];
  const pdf = buildCollectionLetterPdf({
    type: type,
    template: printPackTemplate(type, {
      subject: "Notice {invoiceId}",
      greeting: "Hello",
      paragraphs: ["Pay {customerName}"],
      closing: "Regards",
    }),
    invoices: isolateLoadedInvoices(mixed, "C1"),
    asOf: "2026-09-18",
  });
  const text = pdf.toString("latin1");
  assert.equal(text.indexOf("INV-ACME") >= 0, true);
  assert.equal(text.indexOf("Acme Electric") >= 0, true);
  assert.equal(text.indexOf("INV-BETA") >= 0, false);
  assert.equal(text.indexOf("Beta Lighting") >= 0, false);
});

test("composeLetterBlastMail lists only that customer's invoices", function () {
  const type = resolveLetterType("past-due")!;
  const composed = composeLetterBlastMail({
    letterType: type,
    pack: {
      customerId: "C1",
      customerName: "Acme",
      invoiceIds: ["INV-1"],
      invoices: [
        { invoiceId: "INV-1", customerId: "C1", customerName: "Acme", balance: 50, invoiceDate: null, dueDate: "2026-09-01" },
      ],
    },
    asOf: "2026-09-18",
    senderName: "Y&B",
  });
  assert.match(composed.subject, /Acme/);
  assert.match(composed.html, /INV-1/);
  assert.match(composed.text, /INV-1/);
  assert.doesNotMatch(composed.html, /INV-2|C2|Beta/);
  assert.doesNotMatch(composed.text, /INV-2|C2|Beta/);
  assert.match(composed.html, /This email is for <strong>Acme<\/strong> only/);
});

test("composeLetterBlastMail throws when a pack is mixed", function () {
  assert.throws(function () {
    composeLetterBlastMail({
      letterType: resolveLetterType("reminder")!,
      pack: {
        customerId: "C1",
        customerName: "Acme",
        invoiceIds: ["A", "B"],
        invoices: [
          { invoiceId: "A", customerId: "C1", customerName: "Acme", balance: 1, invoiceDate: null, dueDate: null },
          { invoiceId: "B", customerId: "C2", customerName: "Beta", balance: 2, invoiceDate: null, dueDate: null },
        ],
      },
      asOf: "2026-09-18",
    });
  }, /mixed customers/i);
});

test("applyCustomerHints fills missing AR customer ids but never reassigns a loaded row", function () {
  const mixed = applyCustomerHints(
    [
      loaded({ invoiceId: "A", customerId: "C1", customerName: "Acme" }),
      loaded({ invoiceId: "B", customerId: "", customerName: "" }),
    ],
    { A: "HACKED", B: "C2" }
  );
  assert.equal(mixed[0].customerId, "C1");
  assert.equal(mixed[1].customerId, "C2");
  const packs = groupLoadedInvoicesForBlast(mixed);
  assert.equal(packs.length, 2);
  assert.deepEqual(packs[0].invoiceIds, ["A"]);
  assert.deepEqual(packs[1].invoiceIds, ["B"]);
});

test("parseLetterBlastBody ignores top-level to/recipients so blast cannot become one mixed email", function () {
  const parsed = parseLetterBlastBody({
    letterTypeId: "reminder",
    invoiceIds: ["INV-1", "INV-2"],
    to: "everyone@example.com",
    recipients: ["all@example.com"],
    overrides: { C1: "ap@acme.com", C2: "not-an-email" },
    customers: [{ customerId: "C1", invoiceIds: ["INV-1"] }],
    preview: true,
  });
  assert.equal(isLetterBlastParseError(parsed), false);
  if (isLetterBlastParseError(parsed)) throw new Error("expected parse");
  assert.equal(parsed.preview, true);
  assert.deepEqual(parsed.overrides, { C1: "ap@acme.com" });
  assert.deepEqual(parsed.invalidOverrides, { C2: "not-an-email" });
  assert.deepEqual(parsed.hints, { "INV-1": "C1" });
  assert.equal("to" in parsed, false);
  assert.equal(overrideForCustomer(parsed.overrides, "c1"), "ap@acme.com");
  assert.equal(overrideForCustomer(parsed.overrides, "C9"), null);
  assert.deepEqual(parseEmailOverrides([{ customerId: "C2", email: "ap@beta.com" }]), { C2: "ap@beta.com" });
});

test("selectedBlastPacksFromWorklist is one pack per customer with only that customer's invoices", function () {
  const packs = selectedBlastPacksFromWorklist(
    [
      {
        id: "C1",
        name: "Acme",
        invoiceCount: 2,
        balance: 15,
        invoices: [
          {
            id: "INV-1",
            invoiceNum: "INV-1",
            customerId: "C1",
            customerName: "Acme",
            branch: "",
            dueDate: null,
            invoiceDate: null,
            balance: 10,
            bucket: "0-30",
            daysPastDue: 1,
            status: "Open",
          },
          {
            id: "INV-1b",
            invoiceNum: "INV-1b",
            customerId: "C1",
            customerName: "Acme",
            branch: "",
            dueDate: null,
            invoiceDate: null,
            balance: 5,
            bucket: "0-30",
            daysPastDue: 1,
            status: "Open",
          },
        ],
      },
      {
        id: "C2",
        name: "Beta",
        invoiceCount: 1,
        balance: 20,
        invoices: [
          {
            id: "INV-2",
            invoiceNum: "INV-2",
            customerId: "C2",
            customerName: "Beta",
            branch: "",
            dueDate: null,
            invoiceDate: null,
            balance: 20,
            bucket: "90-120",
            daysPastDue: 100,
            status: "Open",
          },
        ],
      },
    ],
    { "INV-1": true, "INV-2": true }
  );
  assert.equal(packs.length, 2);
  assert.deepEqual(packs[0].invoiceIds, ["INV-1"]);
  assert.deepEqual(packs[1].invoiceIds, ["INV-2"]);
  assert.equal(letterBlastPdfFilename({ key: "past-due", customerId: "C1", asOf: "2026-09-18" }), "collections-past-due-C1-2026-09-18.pdf");
  const evening = new Date("2026-10-23T02:30:00.000Z");
  assert.equal(
    letterBlastPdfFilename({ key: "past-due", customerId: "C1", asOf: "", now: evening }),
    "collections-past-due-C1-2026-10-22.pdf"
  );
  assert.equal(BLAST_CUSTOMER_MAX, 40);
});

test("blast-email route is master-gated and stays on the letter send path", function () {
  const root = process.cwd();
  const route = readFileSync(join(root, "app/api/collections/letters/blast-email/route.ts"), "utf8");
  const mail = readFileSync(join(root, "app/lib/collections/letterBlastMail.ts"), "utf8");
  const client = readFileSync(join(root, "app/collections/letters/CollectionLettersClient.tsx"), "utf8");
  const panel = readFileSync(join(root, "app/components/collections/LetterBlastPanel.tsx"), "utf8");
  assert.match(route, /requireCollectionsTenant/);
  assert.match(route, /previewOrSendLetterBlast/);
  assert.match(route, /loadLetterInvoices/);
  assert.doesNotMatch(route, /ALTER TABLE public\.nte_/i);
  assert.doesNotMatch(mail, /CREATE TABLE/i);
  assert.doesNotMatch(mail, /sendBriefEmail/);
  assert.match(mail, /dispatchMockLetterSend/);
  assert.match(mail, /saveLetterSend/);
  assert.match(client, /Blast email/);
  assert.match(panel, /Xref not loaded|xref not loaded/);
  assert.match(panel, /this send only/);
  assert.match(panel, /no live send|No live email/i);
  assert.match(panel, /Preview message/);
  assert.match(panel, /Preview PDF attachment/);
  assert.match(panel, /Exact recipients preview/);
});
