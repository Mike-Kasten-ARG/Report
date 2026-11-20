/**
 * Collections persistence lives on DATABASE_URL (same Neon as BI / nte_* / tenants).
 * Do not use CRM_DATABASE_URL. The app role has DML after owner GRANT, not CREATE on public.
 */

import { todoSetupMessage, thrownSetupError } from "../auth/setupHttpCopy";

/** Postgres / NeonDbError SQLSTATE. Neon puts this on `.code`. */
export const SQLSTATE_UNDEFINED_TABLE = "42P01";
export const SQLSTATE_INSUFFICIENT_PRIVILEGE = "42501";
export const SQLSTATE_UNDEFINED_COLUMN = "42703";

function collectionsErrorMessage(e: unknown): string {
  if (e && typeof e === "object" && "message" in e) {
    return String((e as { message?: unknown }).message || "");
  }
  return String(e == null ? "" : e);
}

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
  let cur: unknown = e;
  for (let depth = 0; depth < 5 && cur != null; depth++) {
    const msg = collectionsErrorMessage(cur).toLowerCase();
    if (msg.indexOf("permission denied") >= 0) return true;
    cur = cur && typeof cur === "object" ? (cur as { cause?: unknown }).cause : undefined;
  }
  return false;
}

export function isCollectionsMissingRelation(e: unknown): boolean {
  const code = collectionsSqlState(e);
  if (code === SQLSTATE_UNDEFINED_TABLE) return true;
  if (code === SQLSTATE_UNDEFINED_COLUMN) return false;
  let cur: unknown = e;
  for (let depth = 0; depth < 5 && cur != null; depth++) {
    const msg = collectionsErrorMessage(cur).toLowerCase();
    if (/column ["']?.+["']? does not exist/.test(msg)) return false;
    if (msg.indexOf("undefined table") >= 0) return true;
    if (/relation ["']?.+["']? does not exist/.test(msg)) return true;
    cur = cur && typeof cur === "object" ? (cur as { cause?: unknown }).cause : undefined;
  }
  return false;
}

export function isCollectionsMissingColumn(e: unknown): boolean {
  if (collectionsSqlState(e) === SQLSTATE_UNDEFINED_COLUMN) return true;
  const seen = new Set<object>();
  let cur: unknown = e;
  for (let depth = 0; depth < 5 && cur != null; depth++) {
    if (cur && typeof cur === "object") {
      if (seen.has(cur)) break;
      seen.add(cur);
    }
    const msg = collectionsErrorMessage(cur).toLowerCase();
    if (/column ["']?.+["']? does not exist/.test(msg)) return true;
    cur = cur && typeof cur === "object" ? (cur as { cause?: unknown }).cause : undefined;
  }
  return false;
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

export function isCollectionsSetupClassified(e: unknown): boolean {
  const code = collectionsSqlState(e);
  if (
    code === SQLSTATE_UNDEFINED_TABLE ||
    code === SQLSTATE_INSUFFICIENT_PRIVILEGE ||
    code === SQLSTATE_UNDEFINED_COLUMN
  ) {
    return true;
  }
  return isCollectionsMissingRelation(e) || isCollectionsPermissionError(e) || isCollectionsMissingColumn(e);
}

export function wrapCollectionsDb<T>(fn: () => Promise<T>, setupError: (e: unknown) => string): Promise<T> {
  return fn().catch(function (e: unknown) {
    if (isCollectionsSetupClassified(e)) {
      throw collectionsWrappedSetupError(setupError, e);
    }
    throw e;
  });
}

/**
 * List reads degrade on SQLSTATE 42P01, or the same undefined-table wording
 * when Neon omits `.code`. 42501 CREATE is handled by collectionsEnsureCreated.
 * 42703, SELECT 42501, connection, timeout, and syntax stay 503/500 — not empty.
 */
export function isCollectionsReadDegrade(e: unknown): boolean {
  return isCollectionsMissingRelation(e);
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
    if (
      code === SQLSTATE_INSUFFICIENT_PRIVILEGE ||
      code === SQLSTATE_UNDEFINED_TABLE ||
      isCollectionsPermissionError(e) ||
      isCollectionsMissingRelation(e)
    ) {
      return false;
    }
    throw e;
  }
}
