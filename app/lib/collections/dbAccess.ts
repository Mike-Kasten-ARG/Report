/**
 * Collections persistence lives on DATABASE_URL (same Neon as BI / nte_* / tenants).
 * Do not use CRM_DATABASE_URL. The app role has DML after owner GRANT, not CREATE on public.
 */

import { stripAppendedDriverText } from "../auth/setupHttpCopy";

export function isCollectionsPermissionError(e: unknown): boolean {
  const msg = String((e && (e as { message?: string }).message) || e || "").toLowerCase();
  return msg.indexOf("permission denied") >= 0;
}

export function isCollectionsMissingRelation(e: unknown): boolean {
  const msg = String((e && (e as { message?: string }).message) || e || "").toLowerCase();
  if (isCollectionsMissingColumn(e)) return false;
  if (msg.indexOf("undefined table") >= 0) return true;
  return /relation ["']?.+["']? does not exist/.test(msg);
}

export function isCollectionsMissingColumn(e: unknown): boolean {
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
    e && (e as { message?: string }).message ? String((e as { message: string }).message) : "database write failed";
  if (msg.indexOf("TODO(backend)") === 0) {
    const prefix = String(todoPrefix || "").trim();
    if (prefix.indexOf("TODO(backend)") === 0) return stripAppendedDriverText(msg, [prefix]);
    return msg;
  }
  return String(todoPrefix || "").trim();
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
    if (isCollectionsMissingColumn(probeErr)) {
      throw new Error(setupError(probeErr));
    }
    if (isCollectionsPermissionError(probeErr) && !isCollectionsMissingRelation(probeErr)) {
      throw new Error(setupError(probeErr));
    }
    if (!isCollectionsMissingRelation(probeErr) && !isCollectionsPermissionError(probeErr)) {
      throw probeErr;
    }
    return false;
  }
}

export function wrapCollectionsDb<T>(fn: () => Promise<T>, setupError: (e: unknown) => string): Promise<T> {
  return fn().catch(function (e: unknown) {
    if (isCollectionsMissingRelation(e) || isCollectionsPermissionError(e) || isCollectionsMissingColumn(e)) {
      throw new Error(setupError(e));
    }
    throw e;
  });
}
