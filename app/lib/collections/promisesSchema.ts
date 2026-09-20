/**
 * Promise-to-pay + collection notes schema probe.
 * App role has DML after owner GRANT, not CREATE/ALTER on public.
 * Owner DDL: app/lib/collections/promises.sql
 */

import { collectionsSetupErrorMessage, isCollectionsMissingColumn, parseMissingColumnName } from "./dbAccess";

export const PROMISES_SCHEMA_SQL = "app/lib/collections/promises.sql";

/** Exact columns the app SELECTs/INSERTs on public.collection_promises. */
export const COLLECTION_PROMISES_REQUIRED_COLUMNS = [
  "id",
  "tenant_id",
  "customer_id",
  "customer_name",
  "invoice_num",
  "invoice_ids",
  "amount",
  "follow_up_at",
  "status",
  "created_by",
  "created_at",
  "updated_at",
] as const;

/** Exact columns the app SELECTs/INSERTs on public.collection_notes. */
/** Optional PTP workflow columns — probe and degrade; do not fail the API. */
export const COLLECTION_PROMISES_OPTIONAL_COLUMNS = ["promised_at", "paid_amount"] as const;

export const COLLECTION_NOTES_REQUIRED_COLUMNS = [
  "id",
  "tenant_id",
  "customer_id",
  "customer_name",
  "invoice_num",
  "invoice_ids",
  "note_type",
  "promise_id",
  "body",
  "created_by",
  "created_at",
] as const;

/** LIVE-critical notes columns the ensure path must SELECT-probe. */
export const COLLECTION_NOTES_PROBED_COLUMNS = ["invoice_ids", "note_type", "promise_id"] as const;

const CREATE_TABLES_TODO =
  "TODO(backend): create public.collection_promises and public.collection_notes as the database owner (see " +
  PROMISES_SCHEMA_SQL +
  "), then GRANT SELECT/INSERT/UPDATE/DELETE to the app role.";

const COLUMN_ALTER: Record<string, { table: string; spec: string }[]> = {
  invoice_ids: [
    { table: "collection_promises", spec: "invoice_ids jsonb NOT NULL DEFAULT '[]'::jsonb" },
    { table: "collection_notes", spec: "invoice_ids jsonb NOT NULL DEFAULT '[]'::jsonb" },
  ],
  note_type: [{ table: "collection_notes", spec: "note_type text NOT NULL DEFAULT 'call_log'" }],
  promise_id: [{ table: "collection_notes", spec: "promise_id uuid" }],
  invoice_num: [
    { table: "collection_promises", spec: "invoice_num text" },
    { table: "collection_notes", spec: "invoice_num text" },
  ],
  customer_name: [
    { table: "collection_promises", spec: "customer_name text NOT NULL DEFAULT ''" },
    { table: "collection_notes", spec: "customer_name text NOT NULL DEFAULT ''" },
  ],
  promised_at: [{ table: "collection_promises", spec: "promised_at date" }],
  paid_amount: [{ table: "collection_promises", spec: "paid_amount numeric NOT NULL DEFAULT 0" }],
};

export type PromisesSchemaEnsureAction = "ready" | "create" | "alter";

export function missingRequiredColumns(have: string[], required: readonly string[]): string[] {
  const seen: Record<string, true> = {};
  for (let i = 0; i < have.length; i++) {
    const name = String(have[i] || "").trim().toLowerCase();
    if (name) seen[name] = true;
  }
  const missing: string[] = [];
  for (let j = 0; j < required.length; j++) {
    if (!seen[required[j]]) missing.push(required[j]);
  }
  return missing;
}

export function promisesSchemaEnsureAction(opts: {
  promisesTable: boolean;
  notesTable: boolean;
  promisesColumns: string[];
  notesColumns: string[];
}): { action: PromisesSchemaEnsureAction; missing: { table: string; column: string }[] } {
  const missing: { table: string; column: string }[] = [];
  if (opts.promisesTable) {
    const cols = missingRequiredColumns(opts.promisesColumns, COLLECTION_PROMISES_REQUIRED_COLUMNS);
    for (let i = 0; i < cols.length; i++) missing.push({ table: "collection_promises", column: cols[i] });
  }
  if (opts.notesTable) {
    const cols = missingRequiredColumns(opts.notesColumns, COLLECTION_NOTES_REQUIRED_COLUMNS);
    for (let i = 0; i < cols.length; i++) missing.push({ table: "collection_notes", column: cols[i] });
  }
  if (missing.length) return { action: "alter", missing: missing };
  if (opts.promisesTable && opts.notesTable) return { action: "ready", missing: missing };
  return { action: "create", missing: missing };
}

export function alterColumnStatements(column: string): string[] {
  const name = String(column || "").trim().toLowerCase();
  const specs = COLUMN_ALTER[name];
  if (!specs || !specs.length) {
    return [
      "ALTER TABLE public.collection_notes ADD COLUMN IF NOT EXISTS " + (name || "unknown") + ";",
      "ALTER TABLE public.collection_promises ADD COLUMN IF NOT EXISTS " + (name || "unknown") + ";",
    ];
  }
  const out: string[] = [];
  for (let i = 0; i < specs.length; i++) {
    out.push("ALTER TABLE public." + specs[i].table + " ADD COLUMN IF NOT EXISTS " + specs[i].spec + ";");
  }
  return out;
}

export function promisesSchemaAlterTodo(column?: string | null): string {
  const name = String(column || "").trim() || "unknown";
  const alters = alterColumnStatements(name).join(" ");
  return (
    "TODO(backend): ALTER missing column " +
    name +
    " — " +
    alters +
    " See " +
    PROMISES_SCHEMA_SQL +
    ". Do not CREATE TABLE; the collection_* tables already exist. Run as the database owner on DATABASE_URL (not CRM_DATABASE_URL)."
  );
}

export function collectionsDbSetupError(e: unknown): string {
  const msg =
    e && (e as { message?: string }).message ? String((e as { message: string }).message) : "database write failed";
  if (msg.indexOf("TODO(backend)") === 0) return msg;
  if (isCollectionsMissingColumn(e)) {
    return collectionsSetupErrorMessage(e, promisesSchemaAlterTodo(parseMissingColumnName(e)));
  }
  return collectionsSetupErrorMessage(e, CREATE_TABLES_TODO);
}
