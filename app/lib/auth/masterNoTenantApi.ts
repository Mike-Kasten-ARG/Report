/**
 * Exact-path API exemptions for an authenticated Master with no tenant selected.
 *
 * Fail-closed: match exact method+path only, never a /api/me prefix wildcard.
 * Trailing slashes are stripped; query strings are not part of the path
 * (middleware matches req.nextUrl.pathname). Other methods and nearby
 * paths stay tenant-gated. Future /api/me writes must still opt in here.
 * Non-Masters keep the existing tenant-required 403, aside from the
 * multi-tenant all exemption in middleware.
 */

export const MASTER_NO_TENANT_API_EXEMPTIONS = [
  { method: "GET", path: "/api/me/email" },
  { method: "PATCH", path: "/api/me/email" },
  { method: "POST", path: "/api/ask/send-to-me" },
] as const;

function normalizeApiPath(path: string): string {
  const raw = String(path || "");
  if (raw.length > 1 && raw.endsWith("/")) return raw.replace(/\/+$/, "");
  return raw;
}

export function sessionIsMasterWithoutTenant(user?: {
  isMaster?: unknown;
  tenantId?: unknown;
} | null): boolean {
  if (!user || user.isMaster !== true) return false;
  return !String(user.tenantId || "").trim();
}

export function allowsMasterNoTenantApi(opts: {
  isMaster?: unknown;
  method?: string;
  path?: string;
}): boolean {
  if (opts.isMaster !== true) return false;
  const method = String(opts.method || "GET")
    .trim()
    .toUpperCase();
  const path = normalizeApiPath(opts.path || "");
  for (let i = 0; i < MASTER_NO_TENANT_API_EXEMPTIONS.length; i++) {
    const row = MASTER_NO_TENANT_API_EXEMPTIONS[i];
    if (row.method === method && row.path === path) return true;
  }
  return false;
}
