/**
 * Disputes + exceptions schema probe.
 * App role has DML after owner GRANT, not CREATE/ALTER on public.
 * Owner DDL: app/lib/collections/exceptions.sql
 */

import { collectionsSetupErrorMessage, isCollectionsMissingColumn, parseMissingColumnName } from "./dbAccess";

export const EXCEPTIONS_SCHEMA_SQL = "app/lib/collections/exceptions.sql";

export const COLLECTION_EXCEPTIONS_REQUIRED_COLUMNS = [
  "id",
  "tenant_id",
  "customer_id",
  "customer_name",
  "invoice_num",
  "invoice_ids",
  "exception_type",
  "status",
  "reason",
  "created_by",
  "created_at",
  "updated_at",
] as const;

/** Optional columns — probe and degrade; do not fail the API. */
export const COLLECTION_EXCEPTIONS_OPTIONAL_COLUMNS = ["notes", "amount", "resolved_at", "resolved_by"] as const;

export const COLLECTION_EXCEPTIONS_PROBED_COLUMNS = ["invoice_ids", "exception_type", "status", "reason"] as const;

const CREATE_TABLE_TODO =
  "TODO(backend): create public.collection_exceptions as the database owner (see " +
  EXCEPTIONS_SCHEMA_SQL +
  "), then GRANT SELECT/INSERT/UPDATE/DELETE to the app role.";

const COLUMN_ALTER: Record<string, string> = {
  invoice_ids: "invoice_ids jsonb NOT NULL DEFAULT '[]'::jsonb",
  exception_type: "exception_type text NOT NULL",
  status: "status text NOT NULL DEFAULT 'open'",
  reason: "reason text NOT NULL DEFAULT ''",
  notes: "notes text NOT NULL DEFAULT ''",
  amount: "amount numeric",
  invoice_num: "invoice_num text",
  customer_name: "customer_name text NOT NULL DEFAULT ''",
  resolved_at: "resolved_at timestamptz",
  resolved_by: "resolved_by text",
};

export type ExceptionsSchemaEnsureAction = "ready" | "create" | "alter";

export function missingRequiredColumns(have: string[], required: readonly string[]): string[] {
  const seen: Record<string, true> = {};
  for (let i = 0; i < have.length; i++) {
    const name = String(have[i] || "")
      .trim()
      .toLowerCase();
    if (name) seen[name] = true;
  }
  const missing: string[] = [];
  for (let j = 0; j < required.length; j++) {
    if (!seen[required[j]]) missing.push(required[j]);
  }
  return missing;
}

export function exceptionsSchemaEnsureAction(opts: {
  table: boolean;
  columns: string[];
}): { action: ExceptionsSchemaEnsureAction; missing: string[] } {
  if (!opts.table) return { action: "create", missing: [] };
  const missing = missingRequiredColumns(opts.columns, COLLECTION_EXCEPTIONS_REQUIRED_COLUMNS);
  if (missing.length) return { action: "alter", missing: missing };
  return { action: "ready", missing: [] };
}

export function exceptionsAlterColumnStatement(column: string): string {
  const name = String(column || "")
    .trim()
    .toLowerCase();
  const spec = COLUMN_ALTER[name] || (name || "unknown") + " text";
  return "ALTER TABLE public.collection_exceptions ADD COLUMN IF NOT EXISTS " + spec + ";";
}

export function exceptionsSchemaAlterTodo(column?: string | null): string {
  const name = String(column || "").trim() || "unknown";
  return (
    "TODO(backend): ALTER missing column " +
    name +
    " — " +
    exceptionsAlterColumnStatement(name) +
    " See " +
    EXCEPTIONS_SCHEMA_SQL +
    ". Do not CREATE TABLE; public.collection_exceptions already exists. Run as the database owner on DATABASE_URL (not CRM_DATABASE_URL)."
  );
}

export function exceptionsDbSetupError(e: unknown): string {
  const msg =
    e && (e as { message?: string }).message ? String((e as { message: string }).message) : "database write failed";
  if (msg.indexOf("TODO(backend)") === 0) return msg;
  if (isCollectionsMissingColumn(e)) {
    return collectionsSetupErrorMessage(e, exceptionsSchemaAlterTodo(parseMissingColumnName(e)));
  }
  return collectionsSetupErrorMessage(e, CREATE_TABLE_TODO);
}
