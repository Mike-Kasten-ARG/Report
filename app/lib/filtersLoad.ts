import { runtimeCacheGetOrLoad, runtimeCacheKey } from "./runtimeCache";
import type { ProductExclusion, TenantScope } from "./tenant-scope";

/** 10 minutes: first chrome load still pays; sidebar repeats do not. */
export const FILTERS_CACHE_TTL_MS = 10 * 60 * 1000;

export type FiltersQueryKey = {
  startDate?: string | null;
  endDate?: string | null;
};

function token(value: unknown) {
  const text = String(value == null ? "" : value).trim();
  return text && text !== "all" ? text : "";
}

function salesmanLockToken(scope: TenantScope) {
  const tags = scope.tenantTags.slice();
  const parts: string[] = [];
  for (let i = 0; i < tags.length; i++) {
    const tag = tags[i];
    const codes = Object.prototype.hasOwnProperty.call(scope.salesmanByTenant, tag)
      ? scope.salesmanByTenant[tag]
      : null;
    if (codes == null) parts.push(tag + "=*");
    else parts.push(tag + "=[" + codes.slice().sort().join(",") + "]");
  }
  return parts.join(";");
}

function exclusionToken(exclusions: ProductExclusion[] | null | undefined) {
  if (!exclusions || !exclusions.length) return "";
  const parts = exclusions
    .map(function (row) {
      return String(row && row.tag ? row.tag : "") + ":" + String(row && row.productId ? row.productId : "");
    })
    .filter(Boolean)
    .sort();
  return parts.join(",");
}

export function filtersCacheKey(
  scope: TenantScope,
  q: FiltersQueryKey,
  exclusions?: ProductExclusion[] | null
) {
  return runtimeCacheKey([
    "filters",
    scope.cacheKey,
    scope.primary.tag,
    scope.primary.id,
    salesmanLockToken(scope),
    token(q.startDate),
    token(q.endDate),
    exclusionToken(exclusions),
  ]);
}

function skipFiltersCache() {
  return Boolean(process.env.NODE_TEST_CONTEXT);
}

export async function loadFiltersCached<T>(
  scope: TenantScope,
  q: FiltersQueryKey,
  load: () => Promise<T>,
  exclusions?: ProductExclusion[] | null
): Promise<T> {
  if (skipFiltersCache()) return load();
  return runtimeCacheGetOrLoad(filtersCacheKey(scope, q, exclusions), load, FILTERS_CACHE_TTL_MS);
}
