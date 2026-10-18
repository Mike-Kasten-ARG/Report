/**
 * Session cache kinds for hot CRM / 360 lists.
 * Reuses P0 `dashCache` so Demo Mode keys stay `live` vs `demo`.
 */

import { dashCacheKey, readDashCache, writeDashCache, type DashCacheStore } from "./dashCache";

export const CRM_ACCOUNTS_CACHE_KIND = "crm-accounts";
export const CRM_CONTACTS_CACHE_KIND = "crm-contacts";
export const CRM_TODAY_CACHE_KIND = "crm-today";
export const CRM_ACTIVITY_CACHE_KIND = "crm-activity";
export const CRM_QUOTES_CACHE_KIND = "crm-quotes";
/** Bumped off `mikes-360` so Demo/live sessions drop pre-#389 8-row quote tables. */
export const MIKES_360_CACHE_KIND = "mikes-360-v2";

export const LIST_CACHE_MAX_AGE_MS = 12 * 60 * 60 * 1000;

export function listCacheSuffix(parts: Array<string | number | boolean | null | undefined>): string {
  return parts
    .map(function (part) {
      if (part == null || part === false) return "";
      if (part === true) return "1";
      return String(part);
    })
    .join("|");
}

export function listCacheKey(kind: string, suffix: string, demoOn?: boolean) {
  return dashCacheKey(kind, suffix, demoOn);
}

export function readListCache<T>(
  kind: string,
  suffix: string,
  demoOn?: boolean,
  store?: DashCacheStore | null
): { data: T; cachedAt: string } | null {
  const rec = readDashCache(listCacheKey(kind, suffix, demoOn), LIST_CACHE_MAX_AGE_MS, store);
  if (!rec || rec.data == null) return null;
  return { data: rec.data as T, cachedAt: rec.cachedAt };
}

export function writeListCache(
  kind: string,
  suffix: string,
  data: unknown,
  demoOn?: boolean,
  store?: DashCacheStore | null
) {
  return writeDashCache(listCacheKey(kind, suffix, demoOn), kind, suffix, data, demoOn, store);
}
