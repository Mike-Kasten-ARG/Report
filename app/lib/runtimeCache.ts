/**
 * Short-TTL in-process cache for expensive read-only payloads (customer
 * scorecard peer book, etc.).
 *
 * Keys MUST include tenant (company tag). Demo overlay runs after the cache
 * read, so live and Demo share the raw warehouse payload but never share
 * across tenants. Not a substitute for SQL indexes or statement_timeout.
 */

export type RuntimeCacheEntry<T> = {
  expiresAt: number;
  value: T;
};

const store = new Map<string, RuntimeCacheEntry<unknown>>();

/** A few minutes so a cold 360 load and a retry share one peer-book scan. */
export const SCORECARD_PEER_CACHE_TTL_MS = 3 * 60 * 1000;
export const SCORECARD_PEER_REVALIDATE_SECONDS = 180;
export const SCORECARD_PEER_CACHE_KIND = "customer-scorecard-peers";
export const SCORECARD_STATEMENT_TIMEOUT = "55s";

const flights = new Map<string, Promise<unknown>>();

export function runtimeCacheKey(parts: Array<string | number | null | undefined>): string {
  const bits: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    bits.push(String(parts[i] == null ? "" : parts[i]).trim().toLowerCase());
  }
  return bits.join("|");
}

export function runtimeCacheGet<T>(key: string, now = Date.now()): T | null {
  const row = store.get(key);
  if (!row) return null;
  if (!Number.isFinite(row.expiresAt) || row.expiresAt <= now) {
    store.delete(key);
    return null;
  }
  return row.value as T;
}

export function runtimeCacheSet<T>(key: string, value: T, ttlMs: number, now = Date.now()): T {
  const ttl = Number(ttlMs);
  const life = Number.isFinite(ttl) && ttl > 0 ? ttl : SCORECARD_PEER_CACHE_TTL_MS;
  store.set(key, { expiresAt: now + life, value: value });
  return value;
}

export function runtimeCacheClear(key?: string) {
  if (key) store.delete(key);
  else store.clear();
  if (!key) flights.clear();
  else flights.delete(key);
}

/**
 * Same-isolate single-flight: concurrent 360 + scorecard tile misses share one load.
 */
export async function runtimeCacheGetOrLoad<T>(
  key: string,
  load: () => Promise<T>,
  ttlMs?: number,
  now = Date.now()
): Promise<T> {
  const hit = runtimeCacheGet<T>(key, now);
  if (hit !== null && hit !== undefined) return hit;
  const inflight = flights.get(key);
  if (inflight) return inflight as Promise<T>;
  const pending = Promise.resolve()
    .then(load)
    .then(function (value) {
      if (value != null) runtimeCacheSet(key, value, ttlMs == null ? SCORECARD_PEER_CACHE_TTL_MS : ttlMs, now);
      return value;
    })
    .finally(function () {
      flights.delete(key);
    });
  flights.set(key, pending);
  return pending as Promise<T>;
}

export function runtimeCacheSize() {
  return store.size;
}

export function customerScorecardPeerCacheKey(opts: {
  tenantId?: string | null;
  year?: string | number | null;
  month?: string | number | null;
  salesman?: string | null;
  branch?: string | null;
  weights?: unknown;
}): string {
  const tenant = String(opts.tenantId == null ? "" : opts.tenantId).trim();
  return runtimeCacheKey([
    SCORECARD_PEER_CACHE_KIND,
    tenant ? tenant : "tenant:none",
    opts.year == null || opts.year === "" || opts.year === "all" ? "year:all" : String(opts.year),
    opts.month == null || opts.month === "" || opts.month === "all" ? "month:all" : String(opts.month),
    opts.salesman == null || opts.salesman === "" || opts.salesman === "all" ? "sls:all" : String(opts.salesman),
    opts.branch == null || opts.branch === "" || opts.branch === "all" ? "branch:all" : String(opts.branch),
    opts.weights == null ? "w:default" : JSON.stringify(opts.weights),
  ]);
}

export async function withTenantRuntimeCache<T>(opts: {
  tenantId?: string | null;
  key: string;
  ttlMs?: number;
  load: () => Promise<T>;
  now?: number;
}): Promise<T> {
  const tenant = String(opts.tenantId == null ? "" : opts.tenantId).trim();
  const key = runtimeCacheKey(["tenant", tenant ? tenant : "none", opts.key]);
  const now = opts.now == null ? Date.now() : opts.now;
  const hit = runtimeCacheGet<T>(key, now);
  if (hit !== null && hit !== undefined) return hit;
  const value = await opts.load();
  if (value == null) return value;
  runtimeCacheSet(key, value, opts.ttlMs == null ? SCORECARD_PEER_CACHE_TTL_MS : opts.ttlMs, now);
  return value;
}
