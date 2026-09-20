import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_NOTE_TYPE,
  NOTE_TYPES,
  noteInvoiceIds,
  noteInvoiceIdsFromDb,
  noteTypeAuditLabel,
  noteTypeLabel,
  parseLinkedPromiseId,
  parseNoteType,
  parseNoteTypeFilter,
} from "./noteModel";

test("note types are promise_note, exception_note, and call_log", function () {
  assert.deepEqual(NOTE_TYPES.slice(), ["call_log", "promise_note", "exception_note"]);
  assert.equal(DEFAULT_NOTE_TYPE, "call_log");
});

test("parseNoteType accepts aliases and defaults legacy notes to call_log", function () {
  assert.equal(parseNoteType(""), "call_log");
  assert.equal(parseNoteType(null), "call_log");
  assert.equal(parseNoteType("call"), "call_log");
  assert.equal(parseNoteType("Call log"), "call_log");
  assert.equal(parseNoteType("call-note"), "call_log");
  assert.equal(parseNoteType("promise"), "promise_note");
  assert.equal(parseNoteType("Promise note"), "promise_note");
  assert.equal(parseNoteType("ptp"), "promise_note");
  assert.equal(parseNoteType("exception"), "exception_note");
  assert.equal(parseNoteType("dispute"), "exception_note");
  assert.equal(parseNoteType("nope"), "call_log");
  assert.equal(parseNoteType("nope", "promise_note"), "promise_note");
});

test("parseNoteTypeFilter treats all/empty as no restriction", function () {
  assert.equal(parseNoteTypeFilter(""), null);
  assert.equal(parseNoteTypeFilter("all"), null);
  assert.equal(parseNoteTypeFilter("promise_note"), "promise_note");
  assert.equal(parseNoteTypeFilter("exception_note"), "exception_note");
  assert.equal(parseNoteTypeFilter("call-log"), "call_log");
});

test("note labels stay product language", function () {
  assert.equal(noteTypeLabel("promise_note"), "Promise note");
  assert.equal(noteTypeLabel("exception_note"), "Exception note");
  assert.equal(noteTypeLabel("call_log"), "Call log");
  assert.equal(noteTypeAuditLabel("ptp"), "promise note");
  assert.equal(noteTypeAuditLabel("dispute"), "exception note");
  assert.equal(noteTypeAuditLabel(""), "call log");
});

test("linked PTP id must be a uuid; invoices reuse PTP parse helpers", function () {
  assert.equal(parseLinkedPromiseId(""), null);
  assert.equal(parseLinkedPromiseId("not-a-uuid"), null);
  assert.equal(parseLinkedPromiseId("2f1b8a10-3c4d-4e5f-8a9b-0c1d2e3f4a5b"), "2f1b8a10-3c4d-4e5f-8a9b-0c1d2e3f4a5b");
  assert.deepEqual(noteInvoiceIds(["INV-1", "INV-1"], "INV-2"), ["INV-1", "INV-2"]);
  assert.deepEqual(noteInvoiceIdsFromDb('["INV-9"]', "INV-8"), ["INV-9", "INV-8"]);
});
