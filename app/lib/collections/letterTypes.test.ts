import test from "node:test";
import assert from "node:assert/strict";
import {
  fillLetterText,
  isLetterSelectionError,
  letterTemplate,
  listLetterTypes,
  parseLetterSelection,
  resolveLetterType,
  uniqueInvoiceIds,
} from "./letterTypes";

test("letter type list is Reminder / Past due / Final notice with id+name+key", function () {
  assert.deepEqual(listLetterTypes(), [
    { id: "reminder", name: "Reminder", key: "reminder" },
    { id: "past-due", name: "Past due", key: "past-due" },
    { id: "final-notice", name: "Final notice", key: "final-notice" },
  ]);
});

test("resolveLetterType accepts id, key, or display name", function () {
  assert.equal(resolveLetterType("reminder")?.id, "reminder");
  assert.equal(resolveLetterType("past-due")?.name, "Past due");
  assert.equal(resolveLetterType("Past due")?.key, "past-due");
  assert.equal(resolveLetterType("final_notice")?.id, "final-notice");
  assert.equal(resolveLetterType("Final notice")?.key, "final-notice");
  assert.equal(resolveLetterType("nope"), null);
});

test("parseLetterSelection accepts letterTypeId or key plus invoiceIds", function () {
  const byId = parseLetterSelection({
    letterTypeId: "reminder",
    invoiceIds: ["INV-1", "INV-1", " INV-2 "],
    customerId: "C9",
  });
  assert.equal(isLetterSelectionError(byId), false);
  if (!isLetterSelectionError(byId)) {
    assert.equal(byId.letterType.key, "reminder");
    assert.deepEqual(byId.invoiceIds, ["INV-1", "INV-2"]);
    assert.equal(byId.customerId, "C9");
  }
  const byKey = parseLetterSelection({ key: "past-due", invoiceIds: ["A"] });
  assert.equal(isLetterSelectionError(byKey), false);
  if (!isLetterSelectionError(byKey)) {
    assert.equal(byKey.letterType.id, "past-due");
  }
  const missing = parseLetterSelection({ letterTypeId: "reminder", invoiceIds: [] });
  assert.equal(isLetterSelectionError(missing), true);
});

test("uniqueInvoiceIds drops blanks and caps the print pack", function () {
  assert.deepEqual(uniqueInvoiceIds(["", "  ", "1"]), ["1"]);
  assert.equal(uniqueInvoiceIds(new Array(300).fill(0).map(function (_, i) { return String(i + 1); })).length, 250);
});

test("templates fill invoice placeholders", function () {
  const template = letterTemplate(resolveLetterType("final-notice")!);
  const text = fillLetterText(template.paragraphs[0], {
    invoiceId: "1001",
    customerName: "Acme",
    invoiceDate: "2026-01-01",
    dueDate: "2026-02-01",
    balance: "$50.00",
    daysPastDue: "12",
  });
  assert.equal(text.indexOf("1001") >= 0, true);
  assert.equal(text.indexOf("$50.00") >= 0, true);
});
