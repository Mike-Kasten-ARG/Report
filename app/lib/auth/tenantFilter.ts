import { ALL_TENANTS_LABEL, ALL_TENANTS_SELECTION, applyTenantToSearchParams } from "../tenantScopeConstants";

/**
 * Tenant left-rail filter contract (BI 1.1).
 *
 * Coder 3 owns user↔tenant membership join tables. This module does not query
 * `public.memberships` (or any join table). Feed lists through `listTenantsForUser`.
 *
 * ---------------------------------------------------------------------------
 * List (filter options) — GET /api/auth/tenants is the live source of truth.
 *   Coder 3 (#154): membership-filtered via pickableTenantsForUser / public.memberships.
 *   A 3-tenant user sees those 3 only (not every tenant). Master: all active tenants.
 *   → {
 *       tenants: FilterTenant[],   // membership-filtered (or all, if master)
 *       tenantIds: string[],
 *       activeTenantId: string | null,
 *       activeTenant: FilterTenant | null,
 *       isMaster: boolean,
 *       selectedTenantId: string   // alias of activeTenantId ("" if none)
 *     }
 *   FilterTenant = { id, companyTag, name, displayLabel }
 *
 *   Injection points (do not hardcode tenant rows in the rail):
 *     1. GET `TENANT_FILTER_LIST_PATH` (`/api/auth/tenants`) — live memberships
 *     2. `session.user.tenants[]` — JWT snapshot (loading placeholder / Coder 3)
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
  tenantSelection?: string | null;
  /** Coder 3: membership snapshot on the JWT. Live list is GET /api/auth/tenants. */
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

/** User-visible tenant chip/header. Never render raw DB `name` (YB is stored as Hermes). */
export function tenantUiLabel(
  row:
    | {
        id?: string | null;
        name?: string | null;
        tenantName?: string | null;
        companyTag?: string | null;
        tenantCompanyTag?: string | null;
        slug?: string | null;
        displayLabel?: string | null;
      }
    | null
    | undefined
): string {
  const stamped = str(row && row.displayLabel);
  if (stamped) return stamped;
  return tenantDisplayLabel({
    id: row && row.id,
    name: row && (row.name || row.tenantName),
    companyTag: row && (row.companyTag || row.tenantCompanyTag),
    slug: row && row.slug,
  });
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
export function uniqueTenantsById<T extends { id: string }>(tenants: T[]): T[] {
  const out: T[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < tenants.length; i++) {
    const id = str(tenants[i] && tenants[i].id);
    if (!id) continue;
    const key = id.toLowerCase();
    if (seen[key]) continue;
    seen[key] = true;
    out.push(tenants[i]);
  }
  return out;
}

/** True only when the switcher has no tenant id and is not combined "all". */
export function tenantSwitcherSelectPromptVisible(selected: unknown): boolean {
  return !str(selected);
}

export function tenantListHasId(tenants: FilterTenant[], token: string): boolean {
  const wanted = str(token).toLowerCase();
  if (!wanted) return false;
  for (let i = 0; i < tenants.length; i++) {
    if (str(tenants[i].id).toLowerCase() === wanted) return true;
    if (str(tenants[i].companyTag).toLowerCase() === wanted) return true;
  }
  return false;
}

export function parseTenantList(raw: unknown): FilterTenant[] {
  if (!Array.isArray(raw)) return [];
  const out: FilterTenant[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < raw.length; i++) {
    const row = raw[i];
    if (!row || typeof row !== "object") continue;
    const rec = row as Record<string, unknown>;
    const id = str(rec.id || rec.tenantId);
    if (!id) continue;
    const key = id.toLowerCase();
    if (seen[key]) continue;
    seen[key] = true;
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

/** JWT snapshot. Live filter options come from GET /api/auth/tenants. */
export function tenantsFromSession(user: TenantSessionSlice | null | undefined): FilterTenant[] {
  return parseTenantList(user && user.tenants);
}

/**
 * GET /api/auth/tenants (Coder 3) or a raw tenants array.
 * Extra fields (tenantIds, activeTenantId, activeTenant, isMaster) are ignored here.
 */
export function parseAuthTenantsPayload(raw: unknown): FilterTenant[] {
  if (Array.isArray(raw)) return parseTenantList(raw);
  if (!raw || typeof raw !== "object") return [];
  return parseTenantList((raw as { tenants?: unknown }).tenants);
}

/** Canonical payload for GET /api/auth/tenants (ours + Coder 3 #154 fields). */
export function authTenantsPayload(opts: {
  tenants: FilterTenant[];
  selectedTenantId?: string | null;
  isMaster: boolean;
}) {
  const tenants = opts.tenants;
  const selected = str(opts.selectedTenantId);
  const tenantIds: string[] = [];
  let activeTenant: FilterTenant | null = null;
  for (let i = 0; i < tenants.length; i++) {
    tenantIds.push(tenants[i].id);
    if (selected && tenants[i].id === selected) activeTenant = tenants[i];
  }
  return {
    tenants: tenants,
    tenantIds: tenantIds,
    activeTenantId: selected || null,
    activeTenant: activeTenant,
    isMaster: !!opts.isMaster,
    selectedTenantId: selected,
  };
}

/**
 * Left-rail options. Loaded memberships (or master pickable list) are the only
 * options — a 3-tenant user must see those 3, not every tenant. Session tenant
 * is a loading placeholder only when the list has not arrived yet.
 */
export function tenantsForFilterSelect(
  tenants: FilterTenant[],
  session: TenantSessionSlice | null | undefined
): FilterTenant[] {
  const listed = uniqueTenantsById(tenants);
  if (listed.length) return listed;
  const currentId = selectedTenantId(session);
  if (!currentId) return listed;
  return [
    toFilterTenant({
      id: currentId,
      name: session && session.tenantName,
      companyTag: session && session.tenantCompanyTag,
    }),
  ];
}

/** JWT/session.user.tenants[] payload (Coder 3 same shape). */
export function sessionTenantOpts(raw: unknown): { id: string; name: string; companyTag: string }[] {
  const listed = parseTenantList(raw);
  const out: { id: string; name: string; companyTag: string }[] = [];
  for (let i = 0; i < listed.length; i++) {
    out.push({
      id: listed[i].id,
      name: listed[i].name,
      companyTag: listed[i].companyTag,
    });
  }
  return out;
}

export function tenantLabelFromSession(session: TenantSessionSlice | null | undefined): string {
  const selection = str(session && session.tenantSelection);
  if (selection.toLowerCase() === ALL_TENANTS_SELECTION) return ALL_TENANTS_LABEL;
  const id = selectedTenantId(session);
  if (!id && !str(session && session.tenantCompanyTag) && !str(session && session.tenantName)) return "";
  return tenantDisplayLabel({
    name: session && session.tenantName,
    companyTag: session && session.tenantCompanyTag,
  });
}

/** Sidebar footer: URL-selected tenant name, else the JWT/session label. */
export function sidebarFooterTenantLabel(opts: {
  selectedTenantId?: string | null;
  tenants?: Array<{ id?: string | null; name?: string | null; companyTag?: string | null; displayLabel?: string | null }> | null;
  sessionLabel?: string | null;
}): string {
  const selected = str(opts && opts.selectedTenantId);
  if (selected && selected.toLowerCase() !== ALL_TENANTS_SELECTION) {
    const list = opts && Array.isArray(opts.tenants) ? opts.tenants : [];
    for (let i = 0; i < list.length; i++) {
      const row = list[i] || {};
      const id = str(row.id);
      const tag = str(row.companyTag);
      if (id.toLowerCase() === selected.toLowerCase() || tag.toLowerCase() === selected.toLowerCase()) {
        return tenantDisplayLabel({ name: row.name || row.displayLabel, companyTag: tag || id }) || selected;
      }
    }
    return selected;
  }
  return str(opts && opts.sessionLabel);
}

/**
 * API fetch suffix. `_tenant` is a cache-buster so dashboards refetch when the
 * session tenant changes. APIs ignore it and scope via requireApiTenant().
 * Do not put `_tenant` on page Links — use hrefSuffix / omit tenantId.
 */
export function querySuffix(params: URLSearchParams, tenantId?: string): string {
  const copy = new URLSearchParams(params.toString());
  applyTenantToSearchParams(copy, tenantId);
  const id = str(tenantId);
  if (id && id.toLowerCase() !== ALL_TENANTS_SELECTION) {
    copy.set("_tenant", id);
  }
  const qs = copy.toString();
  return qs ? "?" + qs : "";
}
