/**
 * CRM product-access helper.
 *
 * LIVE today: CRM is master-gated (layout + middleware + productsForSession).
 * Tenant auth / per-tenant product flags are still in flight — this module
 * leaves a read hook so tenant CRM can light up without rewriting the homepage.
 *
 * Do not tighten middleware here. Do not invent a flag table. Do not read NTE_*.
 */

export type TenantProductFlags = {
  crm?: boolean | null;
  collections?: boolean | null;
};

export type CrmProductAccessInput = {
  isMaster?: boolean;
  is_master?: boolean;
  tenantFlags?: TenantProductFlags | null;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function boolOrNull(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  return null;
}

function normalizeFlags(value: unknown): TenantProductFlags | null {
  const row = asRecord(value);
  if (!row) return null;
  const crm = boolOrNull(row.crm != null ? row.crm : row.crmEnabled);
  const collections = boolOrNull(row.collections != null ? row.collections : row.collectionsEnabled);
  if (crm == null && collections == null) return null;
  return { crm: crm, collections: collections };
}

/**
 * Hook for tenant product flags. Returns null until tenant auth lands a field.
 * Accepts a future session/tenant object with productFlags, tenantProductFlags,
 * or crmEnabled so callers can pass session.user without a rewrite.
 */
export function readTenantProductFlags(source?: unknown): TenantProductFlags | null {
  const row = asRecord(source);
  if (!row) return null;
  if (row.productFlags != null) return normalizeFlags(row.productFlags);
  if (row.tenantProductFlags != null) return normalizeFlags(row.tenantProductFlags);
  return normalizeFlags(row);
}

/** Current LIVE rule: master always has CRM. Tenant users need an explicit crm: true flag. */
export function canAccessCrmProduct(opts: CrmProductAccessInput): boolean {
  if (opts.isMaster || opts.is_master) return true;
  return !!(opts.tenantFlags && opts.tenantFlags.crm === true);
}
