/**
 * Wave 2 helpers for neon tagged-template queries.
 *
 * nteTenantInSql / uuidTenantInSql / salesmanPredicateSql are the locked
 * TenantScope SQL builders. Neon interpolates ${value} as a bound parameter,
 * so callers write the helper's exact text:
 *   TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
 *   alias.tenant_id = ANY(${tenantIds}::uuid[])
 * and bind scope.tenantTags / scope.tenantIds (never null).
 */

import { TenantAuthError } from "./auth/sessionTenant";
import {
  EMPTY_TENANT_SCOPE,
  requireApiTenantScope,
  uuidTenantInSql,
  type TenantScope,
} from "./tenant-scope";
import { ALL_TENANTS_SELECTION } from "./tenantScopeConstants";

export { salesmanByTenantUnnest, type SalesmanUnnest } from "./tenant-scope";

/** Bound when a selected tag is not in the session scope. Matches no warehouse row. */
export const TENANT_SCOPE_MISMATCH = "__tenant_mismatch__";

export type TenantTagScopeLike = {
  tenantTags?: string[] | null;
};

export type ScopeTagOpts = {
  scope?: TenantScope | null;
  tenantScope?: TenantTagScopeLike | null;
  tenantTags?: string[] | null;
  companyTag?: string | null;
};

export type ScopeIdOpts = {
  scope?: TenantScope | null;
  tenantIds?: string[] | null;
  tenantId?: string | null;
};

function trim(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

function cleanTags(raw?: string[] | null): string[] {
  const out: string[] = [];
  if (!raw || !Array.isArray(raw)) return out;
  for (let i = 0; i < raw.length; i++) {
    const tag = trim(raw[i]);
    if (tag) out.push(tag);
  }
  return out;
}

function selectedCompanyTag(companyTag?: string | null): string {
  const tag = trim(companyTag);
  if (!tag || tag.toLowerCase() === ALL_TENANTS_SELECTION) return "";
  return tag;
}

function tagInList(tags: string[], wanted: string): string | null {
  const needle = trim(wanted).toLowerCase();
  if (!needle) return null;
  for (let i = 0; i < tags.length; i++) {
    if (trim(tags[i]).toLowerCase() === needle) return tags[i];
  }
  return null;
}

function mismatchTags(): string[] {
  return [TENANT_SCOPE_MISMATCH];
}

/** Pick companyTag / tenantScope / tenantTags only — never pass a richer ctx (PredictContext.scope is CrmBookScope). */
export function scopeTagOpts(input: {
  companyTag?: string | null;
  tenantScope?: TenantTagScopeLike | null;
  tenantTags?: string[] | null;
}): ScopeTagOpts {
  return {
    companyTag: input.companyTag,
    tenantScope: input.tenantScope || null,
    tenantTags: input.tenantTags || null,
  };
}

function membershipTags(opts: ScopeTagOpts): string[] {
  const fromScope = cleanTags(opts.tenantScope && opts.tenantScope.tenantTags);
  if (fromScope.length) return fromScope;
  const fromTenantScope = cleanTags(opts.scope && opts.scope.tenantTags);
  if (fromTenantScope.length) return fromTenantScope;
  return cleanTags(opts.tenantTags);
}

/** Resolve NTE company tags. Empty or 'all' → throw (never all-tenants). */
export function resolveNteTags(opts: ScopeTagOpts): string[] {
  const scoped = membershipTags(opts);
  if (scoped.length) {
    return scoped.slice();
  }
  const tag = selectedCompanyTag(opts.companyTag);
  if (!tag) throw new TenantAuthError(403, EMPTY_TENANT_SCOPE);
  return [tag];
}

/**
 * Ask / combined-scope lock (F2). Same rule as Product 360:
 * selected companyTag narrows to that tag when it is in the session;
 * combined with no selected tag uses every membership tag;
 * empty scope throws; out-of-scope selected tag binds a mismatch sentinel.
 * Never fall through unscoped.
 */
export function resolveScopedTenantTags(opts: ScopeTagOpts): string[] {
  const scoped = membershipTags(opts);
  const selected = selectedCompanyTag(opts.companyTag);
  let allowed: string[] = [];
  if (selected) {
    if (scoped.length) {
      const match = tagInList(scoped, selected);
      if (!match) return mismatchTags();
      allowed = [match];
    } else {
      // Bind the selected tag when no session membership is attached. Safe only
      // because every caller supplies a server-resolved companyTag, never a
      // client-forged list.
      allowed = [selected];
    }
  } else if (scoped.length) {
    allowed = scoped.slice();
  }
  if (!allowed.length) {
    throw new TenantAuthError(403, EMPTY_TENANT_SCOPE);
  }
  return allowed;
}

/** Copy Ask session tags onto a loader query. */
export function withScopedTenantTags<T extends object>(
  query: T,
  opts: ScopeTagOpts
): T & { companyTag: string | null; tenantTags: string[]; tenantScope?: TenantTagScopeLike | null } {
  const tenantTags = resolveScopedTenantTags(opts);
  const selected = selectedCompanyTag(opts.companyTag);
  return Object.assign({}, query, {
    companyTag: selected || null,
    tenantTags: tenantTags,
    tenantScope: opts.tenantScope || opts.scope || null,
  });
}

/** Resolve app-table tenant UUIDs. Empty → throw. */
export function resolveTenantIds(opts: ScopeIdOpts): string[] {
  if (opts.scope && opts.scope.tenantIds && opts.scope.tenantIds.length) {
    uuidTenantInSql("t", "${scope.tenantIds}");
    return opts.scope.tenantIds.slice();
  }
  if (opts.tenantIds && opts.tenantIds.length) {
    uuidTenantInSql("t", "${scope.tenantIds}");
    return opts.tenantIds.slice();
  }
  const id = trim(opts.tenantId);
  if (!id) throw new TenantAuthError(403, EMPTY_TENANT_SCOPE);
  uuidTenantInSql("t", "${scope.tenantIds}");
  return [id];
}

export function tenantCustKey(tag: string, cust: string): string {
  return trim(tag) + "|" + trim(cust);
}

export function tenantLabelByTag(scope: TenantScope | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!scope) return out;
  for (let i = 0; i < scope.tenants.length; i++) {
    out[scope.tenants[i].tag] = scope.tenants[i].name || scope.tenants[i].tag;
  }
  return out;
}

export function tenantIdByTag(scope: TenantScope | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!scope) return out;
  for (let i = 0; i < scope.tenants.length; i++) {
    out[scope.tenants[i].tag] = scope.tenants[i].id;
  }
  return out;
}

export const DRILL_TENANT_COLUMN = { key: "tenant", label: "Tenant" };

export function attachDrillTenant<T extends Record<string, unknown>>(
  scope: TenantScope | null | undefined,
  row: T,
  tag: string
): T {
  if (!scope || scope.mode !== "combined") return row;
  const labels = tenantLabelByTag(scope);
  const ids = tenantIdByTag(scope);
  const tenant = trim(tag);
  return Object.assign({}, row, {
    tenant: tenant,
    tenantId: ids[tenant] || tenant,
    tenantLabel: labels[tenant] || tenant,
  });
}

export async function requireScopeForRequest(
  request: Request,
  existing?: TenantScope | null
): Promise<TenantScope> {
  if (existing) return existing;
  const scoped = await requireApiTenantScope(request);
  if (scoped.ok) return scoped.scope;
  let message = "Forbidden";
  try {
    const body = await scoped.response.clone().json();
    message = String((body && body.error) || message);
  } catch {
    /* keep default */
  }
  throw new TenantAuthError(scoped.response.status, message);
}

export function withTenantColumn<T extends { key: string; label: string }>(
  scope: TenantScope | null | undefined,
  columns: T[]
): T[] {
  if (!scope || scope.mode !== "combined") return columns;
  return [{ key: "tenant", label: "Tenant" } as T].concat(columns);
}
