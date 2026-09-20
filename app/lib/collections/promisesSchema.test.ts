import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { collectionsSetupHttpStatus } from "./dbAccess";
import {
  COLLECTION_NOTES_PROBED_COLUMNS,
  COLLECTION_NOTES_REQUIRED_COLUMNS,
  COLLECTION_PROMISES_OPTIONAL_COLUMNS,
  COLLECTION_PROMISES_REQUIRED_COLUMNS,
  alterColumnStatements,
  collectionsDbSetupError,
  missingRequiredColumns,
  promisesSchemaAlterTodo,
  promisesSchemaEnsureAction,
} from "./promisesSchema";

const here = dirname(fileURLToPath(import.meta.url));

test("collectionsDbSetupError says ALTER missing column, not CREATE TABLE", function () {
  const noteType = collectionsDbSetupError(new Error('column "note_type" does not exist'));
  assert.match(noteType, /^TODO\(backend\): ALTER missing column note_type/);
  assert.match(noteType, /ALTER TABLE public\.collection_notes ADD COLUMN IF NOT EXISTS note_type/);
  assert.doesNotMatch(noteType, /create public\.collection_promises/i);
  assert.doesNotMatch(noteType, /create public\.collection_notes/i);
  assert.equal(collectionsSetupHttpStatus(noteType), 503);

  const promiseId = collectionsDbSetupError(new Error('column "promise_id" does not exist'));
  assert.match(promiseId, /ALTER missing column promise_id/);
  assert.match(promiseId, /ADD COLUMN IF NOT EXISTS promise_id uuid/);
  assert.doesNotMatch(promiseId, /create public\.collection/i);

  const invoiceIds = collectionsDbSetupError(new Error('column "invoice_ids" does not exist'));
  assert.match(invoiceIds, /ALTER missing column invoice_ids/);
  assert.match(invoiceIds, /collection_notes ADD COLUMN IF NOT EXISTS invoice_ids/);
  assert.match(invoiceIds, /collection_promises ADD COLUMN IF NOT EXISTS invoice_ids/);
  assert.doesNotMatch(invoiceIds, /create public\.collection/i);
});

test("collectionsDbSetupError still asks to CREATE when the relation is missing", function () {
  const missing = collectionsDbSetupError(new Error('relation "collection_notes" does not exist'));
  assert.match(missing, /create public\.collection_promises and public\.collection_notes/);
  assert.doesNotMatch(missing, /ALTER missing column/);
});

test("ensure plan skips CREATE when tables exist and columns are missing", function () {
  const steepNow = promisesSchemaEnsureAction({
    promisesTable: true,
    notesTable: true,
    promisesColumns: [...COLLECTION_PROMISES_REQUIRED_COLUMNS],
    notesColumns: ["id", "tenant_id", "customer_id", "customer_name", "invoice_num", "invoice_ids", "body", "created_by", "created_at"],
  });
  assert.equal(steepNow.action, "alter");
  assert.deepEqual(
    steepNow.missing.map(function (row) {
      return row.table + "." + row.column;
    }),
    ["collection_notes.note_type", "collection_notes.promise_id"]
  );

  const ready = promisesSchemaEnsureAction({
    promisesTable: true,
    notesTable: true,
    promisesColumns: [...COLLECTION_PROMISES_REQUIRED_COLUMNS],
    notesColumns: [...COLLECTION_NOTES_REQUIRED_COLUMNS],
  });
  assert.equal(ready.action, "ready");

  const fresh = promisesSchemaEnsureAction({
    promisesTable: false,
    notesTable: false,
    promisesColumns: [],
    notesColumns: [],
  });
  assert.equal(fresh.action, "create");
});

test("optional PTP workflow columns are documented and not required", function () {
  assert.deepEqual([...COLLECTION_PROMISES_OPTIONAL_COLUMNS], ["promised_at", "paid_amount"]);
  const required = COLLECTION_PROMISES_REQUIRED_COLUMNS as readonly string[];
  assert.equal(required.indexOf("promised_at"), -1);
  assert.equal(required.indexOf("paid_amount"), -1);
  assert.match(alterColumnStatements("promised_at")[0], /ADD COLUMN IF NOT EXISTS promised_at date/);
  assert.match(alterColumnStatements("paid_amount")[0], /ADD COLUMN IF NOT EXISTS paid_amount numeric/);
});

test("probed notes columns include invoice_ids, note_type, and promise_id", function () {
  assert.deepEqual([...COLLECTION_NOTES_PROBED_COLUMNS], ["invoice_ids", "note_type", "promise_id"]);
  assert.deepEqual(missingRequiredColumns(["invoice_ids"], COLLECTION_NOTES_PROBED_COLUMNS), [
    "note_type",
    "promise_id",
  ]);
});

test("promises.sql documents expected columns and ALTER-not-CREATE", function () {
  const sql = readFileSync(join(here, "promises.sql"), "utf8");
  assert.match(sql, /Expected columns/);
  assert.match(sql, /do not CREATE TABLE/);
  assert.match(sql, /invoice_ids\s+jsonb NOT NULL DEFAULT '\[\]'::jsonb/);
  assert.match(sql, /note_type\s+text NOT NULL DEFAULT 'call_log'/);
  assert.match(sql, /promise_id\s+uuid/);
  assert.match(sql, /promised_at\s+date/);
  assert.match(sql, /paid_amount\s+numeric NOT NULL DEFAULT 0/);
  assert.match(sql, /ALTER TABLE public\.collection_notes\s+ADD COLUMN IF NOT EXISTS note_type/);
  assert.match(sql, /ALTER TABLE public\.collection_notes\s+ADD COLUMN IF NOT EXISTS promise_id/);
});

test("ensurePromisesSchema probes required notes columns and skips CREATE when tables exist", function () {
  const store = readFileSync(join(here, "store.ts"), "utf8");
  assert.match(store, /export async function ensurePromisesSchema/);
  assert.match(store, /to_regclass\('public\.collection_promises'\)/);
  assert.match(store, /to_regclass\('public\.collection_notes'\)/);
  assert.match(store, /SELECT invoice_ids, note_type, promise_id FROM public\.collection_notes LIMIT 0/);
  assert.match(store, /SELECT invoice_ids FROM public\.collection_promises LIMIT 0/);
  assert.match(store, /if \(hasPromises && hasNotes\) return/);
  assert.match(store, /if \(!hasPromises\)/);
  assert.match(store, /if \(!hasNotes\)/);
  assert.equal(store.indexOf("ADD COLUMN IF NOT EXISTS"), -1);
});

test("promisesSchemaAlterTodo names the missing column", function () {
  const todo = promisesSchemaAlterTodo("note_type");
  assert.match(todo, /ALTER missing column note_type/);
  assert.match(todo, /Do not CREATE TABLE/);
  assert.doesNotMatch(todo, /create public\.collection/i);
});
