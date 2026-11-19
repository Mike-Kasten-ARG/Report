/**
 * Collections persistence lives on DATABASE_URL (same Neon as BI / nte_* / tenants).
 * Do not use CRM_DATABASE_URL. The app role has DML after owner GRANT, not CREATE on public.
 */

import { todoSetupMessage, thrownSetupError } from "../auth/setupHttpCopy";

/** Postgres / NeonDbError SQLSTATE. Neon puts this on `.code`. */
export const SQLSTATE_UNDEFINED_TABLE = "42P01";
export const SQLSTATE_INSUFFICIENT_PRIVILEGE = "42501";
export const SQLSTATE_UNDEFINED_COLUMN = "42703";

export function collectionsSqlState(e: unknown): string {
  let cur: unknown = e;
  for (let depth = 0; depth < 5 && cur && typeof cur === "object"; depth++) {
    const row = cur as { code?: unknown; sqlstate?: unknown; cause?: unknown };
    const raw = String(row.code || row.sqlstate || "").trim().toUpperCase();
    if (/^[0-9A-Z]{5}$/.test(raw)) return raw;
    cur = row.cause;
  }
  return "";
}

/** Curated TODO(backend) throw that keeps NeonDbError SQLSTATE on `.code`. */
export function collectionsWrappedSetupError(setupError: (e: unknown) => string, cause: unknown): Error {
  const out = thrownSetupError(setupError(cause), cause) as Error & { code?: string };
  const code = collectionsSqlState(cause);
  if (code) out.code = code;
  return out;
}

export function isCollectionsPermissionError(e: unknown): boolean {
  if (collectionsSqlState(e) === SQLSTATE_INSUFFICIENT_PRIVILEGE) return true;
  const msg = String((e && (e as { message?: string }).message) || e || "").toLowerCase();
  return msg.indexOf("permission denied") >= 0;
}

export function isCollectionsMissingRelation(e: unknown): boolean {
  const code = collectionsSqlState(e);
  if (code === SQLSTATE_UNDEFINED_TABLE) return true;
  if (code === SQLSTATE_UNDEFINED_COLUMN || isCollectionsMissingColumn(e)) return false;
  const msg = String((e && (e as { message?: string }).message) || e || "").toLowerCase();
  if (msg.indexOf("undefined table") >= 0) return true;
  return /relation ["']?.+["']? does not exist/.test(msg);
}

export function isCollectionsMissingColumn(e: unknown): boolean {
  if (collectionsSqlState(e) === SQLSTATE_UNDEFINED_COLUMN) return true;
  const msg = String((e && (e as { message?: string }).message) || e || "").toLowerCase();
  return /column ["']?.+["']? does not exist/.test(msg);
}

export function parseMissingColumnName(e: unknown): string | null {
  const msg = String((e && (e as { message?: string }).message) || e || "");
  const quoted = msg.match(/column "([^"]+)" does not exist/i);
  if (quoted && quoted[1]) return quoted[1];
  const bare = msg.match(/column ([a-z_][a-z0-9_]*) does not exist/i);
  return bare && bare[1] ? bare[1] : null;
}

export function collectionsSetupErrorMessage(e: unknown, todoPrefix: string): string {
  const msg =
    e && (e as { message?: string }).message ? String((e as { message: string }).message) : "";
  return todoSetupMessage(msg, String(todoPrefix || "").trim());
}

/** Owner DDL / missing GRANT is a setup failure, not an application 500. */
export function collectionsSetupHttpStatus(message: string): number {
  const msg = String(message || "");
  if (msg.indexOf("TODO(backend)") === 0 || msg.toLowerCase().indexOf("permission denied") >= 0) {
    return 503;
  }
  return 500;
}

/**
 * If SELECT on existing tables works, skip CREATE/ALTER.
 * Permission denied (table exists, role cannot read) → honest GRANT error, no DDL.
 * Missing column (table exists) → setupError (ALTER), never treat as missing table.
 * Missing relation → false so the caller may try local CREATE (usually still owner-only).
 */
export async function collectionsTablesReadable(
  probe: () => Promise<unknown>,
  setupError: (e: unknown) => string
): Promise<boolean> {
  try {
    await probe();
    return true;
  } catch (probeErr: unknown) {
    const code = collectionsSqlState(probeErr);
    if (code === SQLSTATE_UNDEFINED_COLUMN || isCollectionsMissingColumn(probeErr)) {
      throw collectionsWrappedSetupError(setupError, probeErr);
    }
    if (code === SQLSTATE_UNDEFINED_TABLE || isCollectionsMissingRelation(probeErr)) {
      return false;
    }
    if (code === SQLSTATE_INSUFFICIENT_PRIVILEGE || isCollectionsPermissionError(probeErr)) {
      throw collectionsWrappedSetupError(setupError, probeErr);
    }
    throw probeErr;
  }
}

export function wrapCollectionsDb<T>(fn: () => Promise<T>, setupError: (e: unknown) => string): Promise<T> {
  return fn().catch(function (e: unknown) {
    const code = collectionsSqlState(e);
    if (
      code === SQLSTATE_UNDEFINED_TABLE ||
      code === SQLSTATE_INSUFFICIENT_PRIVILEGE ||
      code === SQLSTATE_UNDEFINED_COLUMN ||
      isCollectionsMissingRelation(e) ||
      isCollectionsPermissionError(e) ||
      isCollectionsMissingColumn(e)
    ) {
      throw collectionsWrappedSetupError(setupError, e);
    }
    throw e;
  });
}

/**
 * List reads degrade only on SQLSTATE 42P01 (undefined_table).
 * 42501 from CREATE is handled by collectionsEnsureCreated returning false.
 * 42703, SELECT 42501, TODO(backend) copy, connection/timeout/syntax stay 503.
 */
export function isCollectionsReadDegrade(e: unknown): boolean {
  return collectionsSqlState(e) === SQLSTATE_UNDEFINED_TABLE;
}

/**
 * Probe-then-CREATE. Returns false when the table is missing (42P01) or the
 * app role cannot CREATE (42501 on the CREATE path). Callers degrade list reads.
 */
export async function collectionsEnsureCreated(
  probe: () => Promise<unknown>,
  create: () => Promise<unknown>,
  setupError: (e: unknown) => string
): Promise<boolean> {
  if (await collectionsTablesReadable(probe, setupError)) return true;
  try {
    await create();
    return true;
  } catch (e: unknown) {
    const code = collectionsSqlState(e);
    if (code === SQLSTATE_INSUFFICIENT_PRIVILEGE || code === SQLSTATE_UNDEFINED_TABLE) {
      return false;
    }
    throw collectionsWrappedSetupError(setupError, e);
  }
}
