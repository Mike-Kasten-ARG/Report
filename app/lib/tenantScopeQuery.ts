/**
 * Wave 2 query helpers for converted ops / returns / inventory / purchasing / predictive.
 * Routes pass TenantScope from requireApiTenantScope. Loaders still accept a
 * legacy companyTag so existing tests can pass a single tag.
 *
 * Empty tenant sets THROW — never NULL-escape to all tenants.
 * This file stays free of next/server so query/unit tests can import it.
 */

import type { TenantScope } from "./tenant-scope";

export const EMPTY_TENANT_SCOPE = "Tenant scope is empty";

export type TenantScopedQuery = {
  tenantScope?: TenantScope | null;
  companyTag?: string | null;
};

function asScope(value: unknown): TenantScope | null {
  if (!value || typeof value !== "object") return null;
  const row = value as TenantScope;
  if (!Array.isArray(row.tenantTags) || !row.tenantTags.length) return null;
  return row;
}

export function tenantTagsFrom(q: TenantScopedQuery | TenantScope | string | null | undefined): string[] {
  if (typeof q === "string") {
    const tag = q.trim();
    if (tag) return [tag];
    throw new Error(EMPTY_TENANT_SCOPE);
  }
  const scope = asScope(q) || (q && asScope((q as TenantScopedQuery).tenantScope));
  if (scope) return scope.tenantTags.slice();
  const tag = q && (q as TenantScopedQuery).companyTag != null ? String((q as TenantScopedQuery).companyTag).trim() : "";
  if (tag) return [tag];
  throw new Error(EMPTY_TENANT_SCOPE);
}

export function tenantCacheKeyFrom(q: TenantScopedQuery | TenantScope | string | null | undefined): string {
  const scope = typeof q === "string" ? null : asScope(q) || (q && asScope((q as TenantScopedQuery).tenantScope));
  if (scope && scope.cacheKey) return scope.cacheKey;
  return "tenants=" + tenantTagsFrom(q).join(",");
}

export function attachTenantScope<T extends object>(
  q: T,
  scope: TenantScope
): T & { companyTag: string; tenantScope: TenantScope } {
  return Object.assign({}, q, {
    companyTag: scope.primary.tag,
    tenantScope: scope,
  });
}

/** Parameterized `TRIM(alias.tenant_id::text) = ANY($n::text[])`. */
export function pushNteTenantAny(
  alias: string,
  parts: string[],
  params: unknown[],
  q: TenantScopedQuery | TenantScope | string | null | undefined,
  startIndex?: number
): number {
  const tags = tenantTagsFrom(q);
  const n = startIndex != null ? startIndex : params.length + 1;
  parts.push("TRIM(" + alias + ".tenant_id::text) = ANY($" + n + "::text[])");
  params.push(tags);
  return n;
}

/** String-built SQL for purchasing helpers that concatenate fragments. */
export function nteTenantAnyLiteral(alias: string, q: TenantScopedQuery | TenantScope | string | null | undefined): string {
  const tags = tenantTagsFrom(q);
  const escaped: string[] = [];
  for (let i = 0; i < tags.length; i++) {
    escaped.push("'" + String(tags[i]).replace(/'/g, "''") + "'");
  }
  return "TRIM(" + alias + ".tenant_id::text) = ANY(ARRAY[" + escaped.join(",") + "]::text[])";
}

export function masterKey(tenantTag: string, code: string): string {
  return String(tenantTag || "").trim() + "|" + String(code || "").trim();
}

export function scopeModeFrom(q: TenantScopedQuery | TenantScope | string | null | undefined): "combined" | "single" {
  if (typeof q === "string") return "single";
  const scope = asScope(q) || (q && asScope((q as TenantScopedQuery).tenantScope));
  if (scope) return scope.mode;
  return "single";
}

export function isCombinedScope(q: TenantScopedQuery | TenantScope | string | null | undefined): boolean {
  return scopeModeFrom(q) === "combined";
}

export function tenantTagOf(row: { tenant?: unknown; tenant_tag?: unknown; tenant_id?: unknown; companyTag?: unknown } | null | undefined): string {
  if (!row) return "";
  return String(row.tenant || row.tenant_tag || row.tenant_id || row.companyTag || "").trim();
}

/** Attach `tenant` only in combined mode. Single-tenant objects stay unchanged. */
export function withTenantField<T extends object>(row: T, tenant: unknown, combined: boolean): T {
  if (!combined) return row;
  const tag = String(tenant == null ? "" : tenant).trim();
  if (!tag) return row;
  return Object.assign({}, row, { tenant: tag });
}

/** Drill/predict query extras: `tenant` only in combined mode. */
export function combinedTenantParams(
  q: TenantScopedQuery | TenantScope | string | null | undefined,
  row?: { tenant?: unknown; tenant_tag?: unknown; tenant_id?: unknown; companyTag?: unknown } | null
): { tenant: string } | Record<string, never> {
  if (!isCombinedScope(q)) return {};
  const tag = tenantTagOf(row);
  return tag ? { tenant: tag } : {};
}
