/**
 * Merge sidebar / switcher query updates onto the live URL.
 * Sequential tenant + year + month changes must not replace the query.
 */

let liveQuery: string | null = null;

function str(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

export function resetLiveSearchParamsForTests() {
  liveQuery = null;
}

export function liveSearchParams(fallback?: URLSearchParams | string | null): URLSearchParams {
  if (liveQuery != null) return new URLSearchParams(liveQuery);
  if (typeof window !== "undefined" && window.location) {
    return new URLSearchParams(window.location.search);
  }
  if (fallback instanceof URLSearchParams) return new URLSearchParams(fallback.toString());
  return new URLSearchParams(str(fallback));
}

export function commitLiveSearchParams(params: URLSearchParams): string {
  liveQuery = params.toString();
  return liveQuery;
}

export function syncLiveSearchParams(observed?: string | null) {
  const seen = str(observed);
  if (liveQuery != null && liveQuery === seen) liveQuery = null;
}

/** Apply one key. "all" / empty deletes the key (sidebar "All Months" etc.). */
export function applySearchParam(params: URLSearchParams, key: string, value: unknown) {
  const raw = str(value);
  if (!raw || raw.toLowerCase() === "all") params.delete(key);
  else params.set(key, raw);
}

export function mergeLiveSearchParams(
  updates: Record<string, unknown>,
  fallback?: URLSearchParams | string | null
): URLSearchParams {
  const params = liveSearchParams(fallback);
  const keys = Object.keys(updates);
  for (let i = 0; i < keys.length; i++) {
    applySearchParam(params, keys[i], updates[keys[i]]);
  }
  commitLiveSearchParams(params);
  return params;
}

export function hrefFromSearchParams(pathname: string, params: URLSearchParams): string {
  const qs = params.toString();
  return qs ? pathname + "?" + qs : pathname;
}
