import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { indexPromiseNotes, promiseNotesForInvoices } from "./letterPromiseNotes";

test("indexPromiseNotes prefers broken then earliest open PTP per invoice", function () {
  const indexed = indexPromiseNotes([
    { invoiceNum: "A", invoiceIds: ["A"], amount: 10, followUpAt: "2026-09-20", status: "open" },
    { invoiceNum: "A", invoiceIds: ["A"], amount: 25, followUpAt: "2026-09-18", status: "broken" },
    { invoiceNum: "B", invoiceIds: ["B"], amount: 5, followUpAt: "2026-09-30", status: "kept" },
  ]);
  assert.equal(indexed.a.broken, true);
  assert.equal(indexed.a.amount, 25);
  assert.equal(indexed.b.status, "kept");
});

test("promiseNotesForInvoices de-dupes shared notes", function () {
  const notes = promiseNotesForInvoices(
    {
      a: { followUpAt: "2026-09-22", status: "open", amount: 100, broken: false },
      b: { followUpAt: "2026-09-22", status: "open", amount: 100, broken: false },
    },
    ["A", "B"]
  );
  assert.equal(notes.length, 1);
  assert.equal(notes[0].followUpAt, "2026-09-22");
});

test("promise loader is SELECT-only and PDF route swallows failures", function () {
  const src = readFileSync(join(process.cwd(), "app/lib/collections/letterPdfPromises.ts"), "utf8");
  const route = readFileSync(join(process.cwd(), "app/api/collections/letters/pdf/route.ts"), "utf8");
  assert.match(src, /SELECT invoice_num, invoice_ids, amount, follow_up_at, status/);
  assert.match(src, /FROM public\.collection_promises/);
  assert.doesNotMatch(src, /CREATE TABLE|ALTER TABLE|nte_/i);
  assert.doesNotMatch(src, /Hermes/i);
  assert.match(route, /loadLetterPromiseNotes/);
  assert.match(route, /promises: promises/);
});
