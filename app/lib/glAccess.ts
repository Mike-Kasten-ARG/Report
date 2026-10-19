/**
 * Client-safe GL lock helpers. Salesman-restricted tenants cannot read GL.
 * Do not import tenant-scope / glScope from client modules — import this file.
 *
 * salesmanByTenant[tag] === null → unrestricted (Master, Demo, tenant_admin)
 * salesmanByTenant[tag] === [] | [..] → salesman restriction → drop from GL
 */

export const GL_DASH_TAB_ID = "gl-dash";
export const GL_FORBIDDEN = "Forbidden";
export const GL_ROLE_DENIED = "Financial statements aren't available for your role.";

export type GlSalesmanByTenant = Record<string, string[] | null>;

export type GlScopeRow = {
  tenantId: string;
  userType?: string | null;
  slsmanCodes?: string[] | null;
};

export type GlMembershipRef = {
  id: string;
  tag: string;
};

/** True when this tenant has a salesman restriction (any assigned codes, including none). */
export function isGlRestricted(codes: string[] | null | undefined): boolean {
  return codes != null;
}

export function salesmanCodesForGl(row: GlScopeRow | null | undefined): string[] | null {
  if (!row || String(row.userType || "").trim() !== "salesman") return null;
  return Array.isArray(row.slsmanCodes) ? row.slsmanCodes.slice() : [];
}

export function salesmanByTenantForGl(
  tenants: GlMembershipRef[],
  rows: GlScopeRow[],
  opts?: { isMaster?: boolean; demo?: boolean; forceDemo?: boolean }
): GlSalesmanByTenant {
  const out: GlSalesmanByTenant = {};
  const unrestricted = !!(opts && (opts.isMaster || opts.demo || opts.forceDemo));
  const byId: Record<string, GlScopeRow> = {};
  if (!unrestricted) {
    for (let i = 0; i < rows.length; i++) {
      byId[String(rows[i].tenantId || "")] = rows[i];
    }
  }
  for (let i = 0; i < tenants.length; i++) {
    const tag = String(tenants[i].tag || "").trim();
    if (!tag) continue;
    if (unrestricted) {
      out[tag] = null;
      continue;
    }
    out[tag] = salesmanCodesForGl(byId[String(tenants[i].id || "")]);
  }
  return out;
}

export function glAllowedTenantTags(
  tenantTags: string[],
  salesmanByTenant: GlSalesmanByTenant
): string[] {
  const out: string[] = [];
  for (let i = 0; i < tenantTags.length; i++) {
    const tag = String(tenantTags[i] || "").trim();
    if (!tag) continue;
    const codes = Object.prototype.hasOwnProperty.call(salesmanByTenant, tag)
      ? salesmanByTenant[tag]
      : null;
    if (!isGlRestricted(codes)) out.push(tag);
  }
  return out;
}

export function glAllowedTenants<T extends { tag: string }>(
  tenants: T[],
  salesmanByTenant: GlSalesmanByTenant
): T[] {
  const tags = glAllowedTenantTags(
    tenants.map(function (row) {
      return row.tag;
    }),
    salesmanByTenant
  );
  const allowed: Record<string, boolean> = {};
  for (let i = 0; i < tags.length; i++) allowed[tags[i]] = true;
  const out: T[] = [];
  for (let i = 0; i < tenants.length; i++) {
    if (allowed[tenants[i].tag]) out.push(tenants[i]);
  }
  return out;
}

export function hasGlAccessFromSalesmanByTenant(
  tenantTags: string[],
  salesmanByTenant: GlSalesmanByTenant
): boolean {
  return glAllowedTenantTags(tenantTags, salesmanByTenant).length > 0;
}

export function hasGlAccessFromMemberships(
  tenants: GlMembershipRef[],
  rows: GlScopeRow[],
  opts?: { isMaster?: boolean; demo?: boolean; forceDemo?: boolean }
): boolean {
  if (opts && (opts.isMaster || opts.demo || opts.forceDemo)) return true;
  const salesmanByTenant = salesmanByTenantForGl(tenants, rows, opts);
  const tags: string[] = [];
  for (let i = 0; i < tenants.length; i++) {
    const tag = String(tenants[i].tag || "").trim();
    if (tag) tags.push(tag);
  }
  return hasGlAccessFromSalesmanByTenant(tags, salesmanByTenant);
}

/** Sign-in / tenant switch: never throw. Missing scope table hides GL. */
export async function safeHasGlAccessForSession(opts: {
  isMaster?: boolean;
  demo?: boolean;
  forceDemo?: boolean;
  tenants: GlMembershipRef[];
  loadRows: () => Promise<GlScopeRow[]>;
}): Promise<boolean> {
  if (opts.isMaster || opts.demo || opts.forceDemo) return true;
  try {
    const rows = await opts.loadRows();
    return hasGlAccessFromMemberships(opts.tenants, rows, opts);
  } catch (err) {
    console.error("[auth] GL access lookup failed", err);
    return false;
  }
}

export function sessionHasGlAccess(user: { hasGlAccess?: boolean | null } | null | undefined): boolean {
  return !user || user.hasGlAccess !== false;
}
