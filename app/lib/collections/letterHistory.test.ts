import test from "node:test";
import assert from "node:assert/strict";
import {
  letterTypeForHistory,
  mapLetterHistoryRow,
  parseHistoryDate,
  parseLetterHistoryAction,
  parseLetterHistoryQuery,
  parseInvoiceIdsJson,
} from "./letterHistory";

test("parseLetterHistoryQuery accepts customer, invoice, template, action, and dates", function () {
  const filters = parseLetterHistoryQuery({
    customerId: "C123",
    invoiceId: "INV-1001",
    letterTypeId: "Past due",
    action: "pdf",
    from: "2026-09-01",
    to: "2026-09-16T12:00:00Z",
    limit: "25",
  });
  assert.deepEqual(filters, {
    customerId: "C123",
    invoiceId: "INV-1001",
    letterTypeId: "past-due",
    action: "pdf",
    from: "2026-09-01",
    to: "2026-09-16",
    limit: 25,
  });
});

test("parseLetterHistoryQuery reads URLSearchParams aliases", function () {
  const params = new URLSearchParams("customer_id=C9&invoiceNum=A1&key=final_notice&action=printed&limit=900");
  const filters = parseLetterHistoryQuery(params);
  assert.equal(filters.customerId, "C9");
  assert.equal(filters.invoiceId, "A1");
  assert.equal(filters.letterTypeId, "final-notice");
  assert.equal(filters.action, "pdf");
  assert.equal(filters.limit, 500);
});

test("history date and action parsers reject junk", function () {
  assert.equal(parseHistoryDate("2026-13-01"), null);
  assert.equal(parseHistoryDate("yesterday"), null);
  assert.equal(parseHistoryDate("2026-09-16"), "2026-09-16");
  assert.equal(parseLetterHistoryAction("assign"), "assign");
  assert.equal(parseLetterHistoryAction("print"), "pdf");
  assert.equal(parseLetterHistoryAction("email"), "email");
  assert.equal(parseLetterHistoryAction("blast"), "email");
  assert.equal(parseLetterHistoryAction("fax"), null);
});

test("mapLetterHistoryRow exposes who, when, template, and invoice IDs", function () {
  const event = mapLetterHistoryRow({
    id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
    letter_type_id: "final-notice",
    customer_id: "C1",
    invoice_ids: ["INV-1", "INV-2"],
    assigned_by: "mike",
    assigned_by_user_id: "u-1",
    action: "assign",
    created_at: "2026-09-16T03:30:00.000Z",
  });
  assert.equal(event.action, "assign");
  assert.equal(event.when, "2026-09-16T03:30:00.000Z");
  assert.deepEqual(event.user, { id: "u-1", username: "mike" });
  assert.deepEqual(event.template, { id: "final-notice", key: "final-notice", name: "Final notice" });
  assert.deepEqual(event.invoiceIds, ["INV-1", "INV-2"]);
  assert.equal(event.customerId, "C1");
});

test("invoice id JSON and unknown templates still round-trip", function () {
  assert.deepEqual(parseInvoiceIdsJson('["A","A"," B "]'), ["A", "B"]);
  assert.deepEqual(letterTypeForHistory("reminder").name, "Reminder");
  assert.equal(letterTypeForHistory("custom-x").id, "custom-x");
});
