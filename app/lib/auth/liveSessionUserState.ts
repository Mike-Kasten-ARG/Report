/**
 * Per-process TTL cache + test injection for the live session-user lookup.
 * Isolated from users.ts so route-test auth mocks do not load passwords.
 *
 * TTL is 60s or less (DEFAULT_LIVE_SESSION_TTL_MS). Membership readers
 * injected via setTenantScopeReadersForTests bypass this cache.
 */

import { AsyncLocalStorage } from "node:async_hooks";

export const DEFAULT_LIVE_SESSION_TTL_MS = 60 * 1000;
/** Cap process TTL maps so they cannot grow without bound. */
export const LIVE_SESSION_CACHE_MAX = 256;

/** Drop expired entries, then oldest insertion order until size < max. */
export function boundTtlCache<T extends { at: number }>(
  cache: Map<string, T>,
  now: number,
  ttlMs: number,
  max = LIVE_SESSION_CACHE_MAX
) {
  const expired: string[] = [];
  cache.forEach(function (entry, key) {
    if (now - entry.at > ttlMs) expired.push(key);
  });
  for (let i = 0; i < expired.length; i++) cache.delete(expired[i]);
  while (cache.size >= max) {
    let oldest: string | null = null;
    cache.forEach(function (_entry, key) {
      if (oldest == null) oldest = key;
    });
    if (oldest == null) break;
    cache.delete(oldest);
  }
}

export type LiveSessionUser = {
  id: string;
  active: boolean;
};

export type FindLiveSessionUserFn = (userId: string) => Promise<LiveSessionUser | null>;

const findLiveSessionUserOverride = new AsyncLocalStorage<FindLiveSessionUserFn>();
const requestUserCache = new AsyncLocalStorage<Map<string, Promise<LiveSessionUser | null>>>();
let findLiveSessionUserForTests: FindLiveSessionUserFn | null = null;
let ttlMsForTests: number | null = null;

function str(value: unknown) {
  return String(value == null ? "" : value).trim();
}

export function liveSessionUserForTests(userId: string): LiveSessionUser {
  return { id: str(userId), active: true };
}

/** Test hook: live user active/deleted checks, isolated to the calling async scope. */
export function runWithFindLiveSessionUserForTests<T>(fn: FindLiveSessionUserFn, run: () => T): T {
  return findLiveSessionUserOverride.run(fn, run);
}

/**
 * Test injection for the live-user lookup. Process-global; ALS override wins.
 * Used by the test runner inject — not a prod DATABASE_URL skip.
 */
export function setFindLiveSessionUserForTests(fn: FindLiveSessionUserFn | null) {
  findLiveSessionUserForTests = fn;
}

export function installLiveSessionUserForTests() {
  findLiveSessionUserForTests = function (userId) {
    return Promise.resolve(liveSessionUserForTests(userId));
  };
}

export function isLiveSessionUserTestHook() {
  return !!findLiveSessionUserForTests || !!findLiveSessionUserOverride.getStore();
}

export function setLiveSessionTtlMsForTests(ms: number | null) {
  ttlMsForTests = ms == null ? null : ms;
}

export function liveSessionTtlMs(): number {
  if (ttlMsForTests != null && Number.isFinite(ttlMsForTests) && ttlMsForTests >= 0) {
    return Math.min(ttlMsForTests, DEFAULT_LIVE_SESSION_TTL_MS);
  }
  const raw = process.env.MEMBERSHIP_TTL_MS;
  if (raw == null || String(raw).trim() === "") return DEFAULT_LIVE_SESSION_TTL_MS;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return DEFAULT_LIVE_SESSION_TTL_MS;
  return Math.min(n, DEFAULT_LIVE_SESSION_TTL_MS);
}

export function runWithLiveSessionUserRequestCache<T>(run: () => T): T {
  if (requestUserCache.getStore()) return run();
  return requestUserCache.run(new Map(), run);
}

export function requestLiveSessionUserCache() {
  return requestUserCache.getStore();
}

export function findLiveSessionUserOverrideFn() {
  return findLiveSessionUserOverride.getStore();
}

export function findLiveSessionUserTestFn() {
  return findLiveSessionUserForTests;
}

export function isLiveSessionUserLookupSql(text: string) {
  return (
    /FROM\s+public\.users/i.test(text) &&
    /CAST\(\s*id AS text\s*\)/i.test(text) &&
    /LIMIT\s+1/i.test(text)
  );
}
