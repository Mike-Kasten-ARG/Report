import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { collectionsSetupHttpStatus } from "./dbAccess";
import {
  COLLECTION_EXCEPTIONS_OPTIONAL_COLUMNS,
  COLLECTION_EXCEPTIONS_PROBED_COLUMNS,
  COLLECTION_EXCEPTIONS_REQUIRED_COLUMNS,
  exceptionsAlterColumnStatement,
  exceptionsDbSetupError,
  exceptionsSchemaAlterTodo,
  exceptionsSchemaEnsureAction,
  missingRequiredColumns,
} from "./exceptionsSchema";

const here = dirname(fileURLToPath(import.meta.url));

test("exceptionsDbSetupError says ALTER missing column, not CREATE TABLE", function () {
  const reason = exceptionsDbSetupError(new Error('column "reason" does not exist'));
  assert.match(reason, /^TODO\(backend\): ALTER missing column reason/);
  assert.match(reason, /ALTER TABLE public\.collection_exceptions ADD COLUMN IF NOT EXISTS reason/);
  assert.doesNotMatch(reason, /create public\.collection_exceptions/i);
  assert.equal(collectionsSetupHttpStatus(reason), 503);
});

test("exceptionsDbSetupError still asks to CREATE when the relation is missing", function () {
  const missing = exceptionsDbSetupError(new Error('relation "collection_exceptions" does not exist'));
  assert.match(missing, /create public\.collection_exceptions/);
  assert.doesNotMatch(missing, /ALTER missing column/);
});

test("ensure plan skips CREATE when the table exists and columns are missing", function () {
  const alter = exceptionsSchemaEnsureAction({
    table: true,
    columns: ["id", "tenant_id", "customer_id", "customer_name", "invoice_num", "invoice_ids", "exception_type", "status", "created_by", "created_at", "updated_at"],
  });
  assert.equal(alter.action, "alter");
  assert.deepEqual(alter.missing, ["reason"]);

  const ready = exceptionsSchemaEnsureAction({
    table: true,
    columns: [...COLLECTION_EXCEPTIONS_REQUIRED_COLUMNS],
  });
  assert.equal(ready.action, "ready");

  const fresh = exceptionsSchemaEnsureAction({ table: false, columns: [] });
  assert.equal(fresh.action, "create");
});

test("optional exception columns are documented and not required", function () {
  assert.deepEqual([...COLLECTION_EXCEPTIONS_OPTIONAL_COLUMNS], ["notes", "amount", "resolved_at", "resolved_by"]);
  const required = COLLECTION_EXCEPTIONS_REQUIRED_COLUMNS as readonly string[];
  assert.equal(required.indexOf("notes"), -1);
  assert.equal(required.indexOf("amount"), -1);
  assert.match(exceptionsAlterColumnStatement("notes"), /ADD COLUMN IF NOT EXISTS notes text/);
  assert.match(exceptionsAlterColumnStatement("amount"), /ADD COLUMN IF NOT EXISTS amount numeric/);
});

test("probed exception columns include type, status, reason, and invoice_ids", function () {
  assert.deepEqual([...COLLECTION_EXCEPTIONS_PROBED_COLUMNS], ["invoice_ids", "exception_type", "status", "reason"]);
  assert.deepEqual(missingRequiredColumns(["invoice_ids"], COLLECTION_EXCEPTIONS_PROBED_COLUMNS), [
    "exception_type",
    "status",
    "reason",
  ]);
});

test("exceptions.sql documents expected columns and ALTER-not-CREATE / no NTE", function () {
  const sql = readFileSync(join(here, "exceptions.sql"), "utf8");
  assert.match(sql, /Expected columns/);
  assert.match(sql, /do not CREATE TABLE/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.collection_exceptions/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS notes/);
  assert.match(sql, /GRANT SELECT, INSERT, UPDATE, DELETE ON public\.collection_exceptions TO authenticator/);
  assert.doesNotMatch(sql, /NTE_/);
  assert.match(sql, /not CRM_DATABASE_URL/);
});

test("ensureExceptionsSchema probes required columns and skips CREATE when the table exists", function () {
  const store = readFileSync(join(here, "exceptionStore.ts"), "utf8");
  assert.match(store, /export async function ensureExceptionsSchema/);
  assert.match(store, /to_regclass\('public\.collection_exceptions'\)/);
  assert.match(store, /SELECT invoice_ids, exception_type, status, reason FROM public\.collection_exceptions LIMIT 0/);
  assert.match(store, /if \(hasTable\)/);
  assert.equal(store.indexOf("ADD COLUMN IF NOT EXISTS"), -1);
  assert.match(store, /tenant_id uuid NOT NULL,/);
  assert.doesNotMatch(store, /tenant_id uuid NOT NULL REFERENCES public\.tenants/);
  assert.match(store, /shouldCacheExceptionWorkflowCaps/);
});

test("exceptionsSchemaAlterTodo names the missing column", function () {
  const todo = exceptionsSchemaAlterTodo("reason");
  assert.match(todo, /ALTER missing column reason/);
  assert.match(todo, /Do not CREATE TABLE/);
  assert.doesNotMatch(todo, /create public\.collection_exceptions/i);
});
