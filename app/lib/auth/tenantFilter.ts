/**
 * Tenant left-rail filter contract (BI 1.1).
 *
 * Coder 3 owns user↔tenant membership join tables. This module does not query
 * `public.memberships` (or any join table). Feed lists through `listTenantsForUser`.
 *
 * ---------------------------------------------------------------------------
 * List (filter options)
 *   Today: GET /api/auth/tenants  (`TENANT_FILTER_LIST_PATH`)
 *   Later (Coder 3): same shape from GET /api/.../tenants or session.user.tenants[]
 *   → {
 *       tenants: FilterTenant[],   // membership-filtered (or all, if master)
 *       isMaster: boolean,
 *       selectedTenantId: string   // session.user.tenantId, "" if none
 *     }
 *   FilterTenant = { id, companyTag, name, displayLabel }
 *
 *   Injection points (do not hardcode tenant rows in the rail):
 *     1. Client prefers `session.user.tenants[]` when Coder 3 puts it on the JWT
 *     2. Else GET `TENANT_FILTER_LIST_PATH` (`/api/auth/tenants`)
 *     3. Server list: `listTenantsForUser` in `listTenantsForUser.ts`
 *   Default delegate: `pickableTenantsForUser` in `app/lib/auth/users.ts`.
 *   This file is client-safe and must not import join tables or `users.ts`.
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
/** Swap this path when Coder 3 lands a membership-filtered tenants route. */
export const TENANT_FILTER_LIST_PATH = "/api/auth/tenants";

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
  /** Coder 3: optional membership-filtered list. Filter UI prefers this when present. */
  tenants?: unknown;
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

/**
 * Normalize GET /api/.../tenants payloads or session.user.tenants[] into FilterTenant.
 * Accepts id|tenantId, name|tenantName, companyTag|company_tag|tenantCompanyTag.
 */
export function parseTenantList(raw: unknown): FilterTenant[] {
  if (!Array.isArray(raw)) return [];
  const out: FilterTenant[] = [];
  for (let i = 0; i < raw.length; i++) {
    const row = raw[i];
    if (!row || typeof row !== "object") continue;
    const rec = row as Record<string, unknown>;
    const id = str(rec.id || rec.tenantId);
    if (!id) continue;
    out.push(
      toFilterTenant({
        id: id,
        name: str(rec.name || rec.tenantName),
        companyTag: str(rec.companyTag || rec.company_tag || rec.tenantCompanyTag),
        slug: str(rec.slug),
      })
    );
  }
  return out;
}

/** Coder 3 session hook: non-empty session.user.tenants[] wins over GET /api/auth/tenants. */
export function tenantsFromSession(user: TenantSessionSlice | null | undefined): FilterTenant[] {
  return parseTenantList(user && user.tenants);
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
