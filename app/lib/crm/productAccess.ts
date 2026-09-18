/**
 * CRM product-access helper.
 *
 * LIVE today: CRM is master-gated (layout + middleware + productsForSession).
 * Tenant product auth (#201) is still open — this module soft-gates on the
 * session fields that PR will add (`allowedProducts`, productFlags) without
 * importing that branch.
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
  allowedProducts?: string[] | null;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function boolOrNull(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  return null;
}

function productIds(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const out: string[] = [];
  for (let i = 0; i < value.length; i++) {
    const id = String(value[i] == null ? "" : value[i]).trim().toLowerCase();
    if (id) out.push(id);
  }
  return out;
}

function hasProduct(ids: string[] | null | undefined, id: string): boolean {
  if (!ids) return false;
  return ids.indexOf(id) >= 0;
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
 * Accepts session.user from #201 (`allowedProducts`) plus productFlags /
 * tenantProductFlags / crmEnabled so the homepage does not need that branch.
 */
export function readTenantProductFlags(source?: unknown): TenantProductFlags | null {
  const row = asRecord(source);
  if (!row) return null;
  const allowed = productIds(row.allowedProducts);
  if (allowed) {
    return {
      crm: hasProduct(allowed, "crm"),
      collections: hasProduct(allowed, "collections"),
    };
  }
  if (row.productFlags != null) return normalizeFlags(row.productFlags);
  if (row.tenantProductFlags != null) return normalizeFlags(row.tenantProductFlags);
  return normalizeFlags(row);
}

export function readAllowedProducts(source?: unknown): string[] | null {
  const row = asRecord(source);
  if (!row) return null;
  return productIds(row.allowedProducts);
}

/** Master always has CRM. Tenant users need allowedProducts/crm flag once #201 lands. */
export function canAccessCrmProduct(opts: CrmProductAccessInput): boolean {
  if (opts.isMaster || opts.is_master) return true;
  if (opts.allowedProducts) return hasProduct(productIds(opts.allowedProducts), "crm");
  return !!(opts.tenantFlags && opts.tenantFlags.crm === true);
}
