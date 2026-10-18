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
  nteTenantInSql,
  requireApiTenantScope,
  salesmanPredicateSql,
  uuidTenantInSql,
  type TenantScope,
} from "./tenant-scope";

export type ScopeTagOpts = {
  scope?: TenantScope | null;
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

/** Resolve NTE company tags. Empty → throw (never all-tenants). */
export function resolveNteTags(opts: ScopeTagOpts): string[] {
  if (opts.scope && opts.scope.tenantTags && opts.scope.tenantTags.length) {
    nteTenantInSql("h", "${scope.tenantTags}");
    return opts.scope.tenantTags.slice();
  }
  if (opts.tenantTags && opts.tenantTags.length) {
    nteTenantInSql("h", "${scope.tenantTags}");
    return opts.tenantTags.slice();
  }
  const tag = trim(opts.companyTag);
  if (!tag) throw new TenantAuthError(403, EMPTY_TENANT_SCOPE);
  nteTenantInSql("h", "${scope.tenantTags}");
  return [tag];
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

export type SalesmanUnnest = {
  tags: string[];
  restricted: boolean[];
  codesCsv: string[];
  needed: boolean;
};

/**
 * Neon-bindable form of salesmanPredicateSql.
 * EXISTS (SELECT 1 FROM unnest(tags, restricted, codesCsv) s(tag,r,c)
 *   WHERE TRIM(alias.tenant_id::text)=s.tag
 *     AND (NOT s.r OR TRIM(alias.slsman) = ANY(string_to_array(s.c, ','))))
 * needed=false when every tenant is unrestricted (skip the extra AND).
 */
export function salesmanByTenantUnnest(scope: TenantScope): SalesmanUnnest {
  salesmanPredicateSql("h", scope, []);
  const tags = scope.tenantTags.slice();
  const restricted: boolean[] = [];
  const codesCsv: string[] = [];
  let needed = false;
  for (let i = 0; i < tags.length; i++) {
    const codes = Object.prototype.hasOwnProperty.call(scope.salesmanByTenant, tags[i])
      ? scope.salesmanByTenant[tags[i]]
      : null;
    if (codes === null || codes === undefined) {
      restricted.push(false);
      codesCsv.push("");
    } else {
      needed = true;
      restricted.push(true);
      codesCsv.push(codes.join(","));
    }
  }
  return { tags: tags, restricted: restricted, codesCsv: codesCsv, needed: needed };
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
