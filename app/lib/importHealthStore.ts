/**
 * App-owned import_health_snapshots for row-count deltas.
 * Probe then CREATE IF NOT EXISTS. Never ALTER nte_*.
 */

import { todoSetupMessage } from "./auth/setupHttpCopy";
import { getSql } from "./db";

export const IMPORT_HEALTH_SNAPSHOT_TABLE = "import_health_snapshots";
export { SNAPSHOT_MIN_INTERVAL_MS, countsChanged, shouldWriteSnapshot } from "./importHealth";

type EnsureState = "unknown" | "ok" | "missing";
let ensureState: EnsureState = "unknown";

export type ImportHealthSnapshotRow = {
  id: string;
  companyTag: string;
  capturedAt: string;
  payload: unknown;
};

function isPermissionError(e: unknown) {
  const msg = String((e && (e as { message?: string }).message) || e || "").toLowerCase();
  return msg.indexOf("permission denied") >= 0;
}

function isMissingRelation(e: unknown) {
  const msg = String((e && (e as { message?: string }).message) || e || "").toLowerCase();
  return msg.indexOf("does not exist") >= 0 || msg.indexOf("undefined table") >= 0;
}

export const IMPORT_HEALTH_SETUP_TODO =
  "TODO(backend): create public.import_health_snapshots as the database owner (see app/lib/importHealth/schema.sql), then GRANT SELECT/INSERT to the app role.";

export function importHealthDbSetupError(e: unknown) {
  const msg = e && (e as { message?: string }).message ? String((e as { message: string }).message) : "";
  return todoSetupMessage(msg, IMPORT_HEALTH_SETUP_TODO);
}

export async function ensureImportHealthSchema(): Promise<boolean> {
  if (ensureState === "ok") return true;
  if (ensureState === "missing") return false;
  const sql = getSql();
  try {
    await sql`SELECT 1 FROM public.import_health_snapshots LIMIT 0`;
    ensureState = "ok";
    return true;
  } catch (probeErr: unknown) {
    if (isPermissionError(probeErr) && !isMissingRelation(probeErr)) {
      ensureState = "missing";
      return false;
    }
    if (!isMissingRelation(probeErr) && !isPermissionError(probeErr)) {
      throw probeErr;
    }
  }
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS public.import_health_snapshots (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        company_tag text NOT NULL,
        captured_at timestamptz NOT NULL DEFAULT now(),
        payload jsonb NOT NULL DEFAULT '{}'::jsonb
      )
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS import_health_snapshots_tag_captured_idx
        ON public.import_health_snapshots (company_tag, captured_at DESC)
    `;
    ensureState = "ok";
    return true;
  } catch (e: unknown) {
    if (isPermissionError(e)) {
      ensureState = "missing";
      return false;
    }
    throw e;
  }
}

function asRows(raw: unknown): Record<string, unknown>[] {
  if (Array.isArray(raw)) return raw as Record<string, unknown>[];
  return [];
}

export async function loadLatestImportHealthSnapshot(companyTag: string): Promise<ImportHealthSnapshotRow | null> {
  const tag = String(companyTag || "").trim();
  if (!tag) return null;
  const ready = await ensureImportHealthSchema();
  if (!ready) return null;
  const sql = getSql();
  try {
    const rows = asRows(
      await sql`
        SELECT id::text as id, company_tag, captured_at, payload
        FROM public.import_health_snapshots
        WHERE TRIM(company_tag) = ${tag}
        ORDER BY captured_at DESC
        LIMIT 1
      `
    );
    const row = rows[0];
    if (!row) return null;
    const captured = row.captured_at instanceof Date ? row.captured_at.toISOString() : String(row.captured_at || "");
    return {
      id: String(row.id || ""),
      companyTag: String(row.company_tag || tag),
      capturedAt: captured,
      payload: row.payload,
    };
  } catch (e: unknown) {
    if (isPermissionError(e) || isMissingRelation(e)) return null;
    throw e;
  }
}

export async function saveImportHealthSnapshot(opts: {
  companyTag: string;
  payload: unknown;
}): Promise<ImportHealthSnapshotRow | null> {
  const tag = String(opts.companyTag || "").trim();
  if (!tag) return null;
  const ready = await ensureImportHealthSchema();
  if (!ready) return null;
  const sql = getSql();
  try {
    const rows = asRows(
      await sql`
        INSERT INTO public.import_health_snapshots (company_tag, payload)
        VALUES (${tag}, ${JSON.stringify(opts.payload || {})}::jsonb)
        RETURNING id::text as id, company_tag, captured_at, payload
      `
    );
    const row = rows[0];
    if (!row) return null;
    const captured = row.captured_at instanceof Date ? row.captured_at.toISOString() : String(row.captured_at || "");
    return {
      id: String(row.id || ""),
      companyTag: String(row.company_tag || tag),
      capturedAt: captured,
      payload: row.payload,
    };
  } catch (e: unknown) {
    if (isPermissionError(e) || isMissingRelation(e)) return null;
    throw e;
  }
}

