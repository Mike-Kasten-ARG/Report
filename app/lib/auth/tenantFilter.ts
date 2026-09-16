/**
 * Tenant left-rail filter contract (BI 1.1).
 *
 * Coder 3 owns user↔tenant membership join tables. This module does not query
 * `public.memberships` (or any join table). Feed lists through `listTenantsForUser`.
 *
 * ---------------------------------------------------------------------------
 * List (filter options)
 *   GET /api/auth/tenants
 *   → {
 *       tenants: FilterTenant[],   // membership-filtered (or all, if master)
 *       isMaster: boolean,
 *       selectedTenantId: string   // session.user.tenantId, "" if none
 *     }
 *   FilterTenant = { id, companyTag, name, displayLabel }
 *
 *   Injection point: `listTenantsForUser({ userId, isMaster })` in
 *   `app/lib/auth/listTenantsForUser.ts` (server-only).
 *   Default delegate: `pickableTenantsForUser` in `app/lib/auth/users.ts`
 *   (memberships SQL lives there — keep it there). This file is client-safe
 *   and must not import join tables or `users.ts`.
 *
 * Selection (session / UI)
 *   Stored on the Auth.js JWT/session — not a URL param:
 *     session.user.tenantId            UUID  ← selectedTenantId
 *     session.user.tenantCompanyTag    text  (nte_* scope, e.g. "yb")
 *     session.user.tenantName          text  (raw DB name; do not show as-is)
 *     session.user.allowedTenantIds    UUID[]
 *   Switch: `useSession().update({ tenantId })` (same as /login/select-tenant).
 *   Server gate: `userCanActivateTenant` (membership or master).
 *
 * Display map
 *   `tenantDisplayLabel()`: slug/companyTag `yb` / `YB` → **Y&B**
 *   Never show "Hermes". Never show raw "YB".
 *
 * Dashboards (how they read the selected tenant)
 *   Route handlers call `requireApiTenant(request)` / `getSessionTenant()`
 *   in `app/lib/auth/sessionTenant.ts`:
 *     tenant.tenantId          → uuid-scoped tables (`uuidTenantSql`)
 *     tenant.tenantCompanyTag  → nte_* (`nteCompanyTagSql`, text e.g. 'yb')
 *   Do not read tenant from search params. Year/Month/Salesman stay URL filters.
 * ---------------------------------------------------------------------------
 */

export const TENANT_SLUG_YB = "yb";
export const TENANT_DISPLAY_YB = "Y&B";

export type FilterTenant = {
  id: string;
  companyTag: string;
  name: string;
  displayLabel: string;
};

export type TenantDisplayInput = {
  id?: string | null;
  companyTag?: string | null;
  slug?: string | null;
  name?: string | null;
};

export type TenantSessionSlice = {
  tenantId?: string | null;
  tenantCompanyTag?: string | null;
  tenantName?: string | null;
};

function str(value: unknown) {
  return String(value == null ? "" : value).trim();
}

export function isYbSlug(value: unknown): boolean {
  return str(value).toLowerCase() === TENANT_SLUG_YB;
}

export function tenantDisplayLabel(input: TenantDisplayInput | null | undefined): string {
  const companyTag = str(input && (input.companyTag || input.slug));
  if (isYbSlug(companyTag)) return TENANT_DISPLAY_YB;
  const name = str(input && input.name);
  const nameKey = name.toLowerCase();
  if (name && nameKey !== "hermes") {
    if (isYbSlug(name)) return TENANT_DISPLAY_YB;
    return name;
  }
  if (companyTag) return companyTag.toUpperCase();
  return "Tenant";
}

/** Session field the filter binds to. Coder 3: keep writing this on JWT update. */
export function selectedTenantId(user: TenantSessionSlice | null | undefined): string {
  return str(user && user.tenantId);
}

export function toFilterTenant(row: {
  id: string;
  name?: string | null;
  company_tag?: string | null;
  companyTag?: string | null;
  slug?: string | null;
}): FilterTenant {
  const companyTag = str(row.companyTag || row.company_tag || row.slug);
  const name = str(row.name);
  return {
    id: str(row.id),
    name: name,
    companyTag: companyTag,
    displayLabel: tenantDisplayLabel({ companyTag: companyTag, slug: row.slug, name: name }),
  };
}

/** Ensure the session tenant appears even before GET /api/auth/tenants returns. */
export function tenantsForFilterSelect(
  tenants: FilterTenant[],
  session: TenantSessionSlice | null | undefined
): FilterTenant[] {
  const currentId = selectedTenantId(session);
  if (!currentId) return tenants;
  for (let i = 0; i < tenants.length; i++) {
    if (tenants[i].id === currentId) return tenants;
  }
  return [
    toFilterTenant({
      id: currentId,
      name: session && session.tenantName,
      companyTag: session && session.tenantCompanyTag,
    }),
  ].concat(tenants);
}

export function tenantLabelFromSession(session: TenantSessionSlice | null | undefined): string {
  const id = selectedTenantId(session);
  if (!id && !str(session && session.tenantCompanyTag) && !str(session && session.tenantName)) return "";
  return tenantDisplayLabel({
    name: session && session.tenantName,
    companyTag: session && session.tenantCompanyTag,
  });
}
