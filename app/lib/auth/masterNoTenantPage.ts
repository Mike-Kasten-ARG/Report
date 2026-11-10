/**
 * Exact-path PAGE exemption for an authenticated Master with no tenant selected.
 *
 * Fail-closed: match the exact path only, never a prefix wildcard.
 * Nearby paths such as /profiles or nested segments keep the select-tenant redirect.
 * API exemptions live in masterNoTenantApi (Voice G3 / #531); do not fold them in here.
 */

export const MASTER_NO_TENANT_PAGE_EXEMPTIONS = ["/profile"] as const;

function normalizePagePath(path: string): string {
  const raw = String(path || "");
  if (raw.length > 1 && raw.endsWith("/")) return raw.replace(/\/+$/, "");
  return raw;
}

export function allowsMasterNoTenantPage(opts: {
  isMaster?: unknown;
  path?: string;
}): boolean {
  if (opts.isMaster !== true) return false;
  const path = normalizePagePath(opts.path || "");
  for (let i = 0; i < MASTER_NO_TENANT_PAGE_EXEMPTIONS.length; i++) {
    if (MASTER_NO_TENANT_PAGE_EXEMPTIONS[i] === path) return true;
  }
  return false;
}
