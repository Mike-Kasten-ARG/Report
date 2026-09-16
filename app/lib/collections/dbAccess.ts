/**
 * Collections persistence lives on DATABASE_URL (same Neon as BI / nte_* / tenants).
 * Do not use CRM_DATABASE_URL. The app role has DML after owner GRANT, not CREATE on public.
 */

export function isCollectionsPermissionError(e: unknown): boolean {
  const msg = String((e && (e as { message?: string }).message) || e || "").toLowerCase();
  return msg.indexOf("permission denied") >= 0;
}

export function isCollectionsMissingRelation(e: unknown): boolean {
  const msg = String((e && (e as { message?: string }).message) || e || "").toLowerCase();
  return msg.indexOf("does not exist") >= 0 || msg.indexOf("undefined table") >= 0;
}

export function collectionsSetupErrorMessage(e: unknown, todoPrefix: string): string {
  const msg =
    e && (e as { message?: string }).message ? String((e as { message: string }).message) : "database write failed";
  if (msg.indexOf("TODO(backend)") === 0) return msg;
  return todoPrefix + " " + msg;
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
    if (isCollectionsMissingRelation(e) || isCollectionsPermissionError(e)) {
      throw new Error(setupError(e));
    }
    throw e;
  });
}
