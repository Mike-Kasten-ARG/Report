import test from "node:test";
import assert from "node:assert/strict";
import {
  LETTER_BRAND,
  LETTER_INVOICE_PROSE_MAX,
  LETTER_SENDER_FALLBACK,
  formatDaysPastDue,
  formatLetterDate,
  formatLetterMoney,
  invoiceCountLabel,
  invoiceIdsForLetterCopy,
  letterSenderName,
  letterSourceLabel,
  remittanceInvoiceReference,
} from "./letterFormat";

test("letter sender falls back tenant then MCubed Collections", function () {
  assert.equal(letterSenderName("Y&B", "Demo Co"), "Y&B");
  assert.equal(letterSenderName("", "Demo Co"), "Demo Co");
  assert.equal(letterSenderName(null, null), LETTER_SENDER_FALLBACK);
  assert.equal(LETTER_SENDER_FALLBACK, "MCubed Collections");
  assert.equal(LETTER_BRAND, "Ask Mike Collections");
});

test("letter dates and money are print-pack formatted", function () {
  assert.equal(formatLetterDate("2026-09-16"), "September 16, 2026");
  assert.equal(formatLetterDate("2026-08-01"), "August 1, 2026");
  assert.equal(formatLetterDate(""), "-");
  assert.equal(formatLetterDate(null), "-");
  assert.equal(formatLetterMoney(1250.5), "$1,250.50");
  assert.equal(formatLetterMoney(-40), "-$40.00");
  assert.equal(formatDaysPastDue(0), "Current");
  assert.equal(formatDaysPastDue(1), "1 day");
  assert.equal(formatDaysPastDue(15), "15 days");
  assert.equal(letterSourceLabel("master"), "Letter Type Master");
  assert.equal(letterSourceLabel("missing-master"), "master text missing");
});

test("large invoice packs summarize in letter copy instead of dumping ids", function () {
  assert.equal(LETTER_INVOICE_PROSE_MAX, 12);
  assert.equal(invoiceCountLabel(1), "1 invoice");
  assert.equal(invoiceCountLabel(1157), "1,157 invoices");
  assert.equal(invoiceIdsForLetterCopy(["10442"]), "10442");
  assert.equal(invoiceIdsForLetterCopy(["A", "B"]), "A, B");
  const many: string[] = [];
  for (let i = 1; i <= 1157; i++) many.push("INV-" + i);
  assert.equal(invoiceIdsForLetterCopy(many), "1,157 invoices listed below");
  assert.equal(remittanceInvoiceReference(["10442"]), " Reference invoice 10442 on your remittance.");
  assert.equal(
    remittanceInvoiceReference(many),
    " Reference the 1,157 invoices listed above on your remittance."
  );
});
