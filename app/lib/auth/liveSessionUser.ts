/**
 * Live JWT-user check. Isolated from users.ts so route-test auth mocks
 * do not load passwords / membership writers.
 *
 * One indexed lookup: users id + active. Cached ≤60s (and per request)
 * so loadSessionTenant and resolveTenantScope share a single read.
 * Deactivated or deleted users fail closed (401).
 */

import { getSql } from "../db";
import { TenantAuthError } from "./tenantAuthError";
import {
  boundTtlCache,
  findLiveSessionUserOverrideFn,
  findLiveSessionUserTestFn,
  liveSessionTtlMs,
  requestLiveSessionUserCache,
  runWithLiveSessionUserRequestCache,
  type LiveSessionUser,
} from "./liveSessionUserState";

export type { LiveSessionUser, FindLiveSessionUserFn } from "./liveSessionUserState";
export {
  DEFAULT_LIVE_SESSION_TTL_MS,
  LIVE_SESSION_CACHE_MAX,
  boundTtlCache,
  installLiveSessionUserForTests,
  isLiveSessionUserLookupSql,
  isLiveSessionUserTestHook,
  liveSessionTtlMs,
  liveSessionUserForTests,
  runWithFindLiveSessionUserForTests,
  runWithLiveSessionUserRequestCache,
  setFindLiveSessionUserForTests,
  setLiveSessionTtlMsForTests,
} from "./liveSessionUserState";

export const SESSION_USER_UNAVAILABLE = "Session user unavailable";

const userTtlCache = new Map<string, { at: number; user: LiveSessionUser | null }>();
const userInflight = new Map<string, Promise<LiveSessionUser | null>>();
let queryFailureForTests: Error | null = null;

function str(value: unknown) {
  return String(value == null ? "" : value).trim();
}

function boolish(value: unknown) {
  if (value === true || value === 1) return true;
  const s = str(value).toLowerCase();
  return s === "t" || s === "true" || s === "1" || s === "yes" || s === "y";
}

export function clearLiveSessionUserCacheForTests() {
  userTtlCache.clear();
  userInflight.clear();
  queryFailureForTests = null;
}

export function setLiveSessionUserQueryFailureForTests(err: Error | null) {
  queryFailureForTests = err;
}

export function liveSessionUserTtlCacheSizeForTests() {
  return userTtlCache.size;
}

export function seedLiveSessionUserTtlCacheForTests(count: number) {
  for (let i = 0; i < count; i++) {
    rememberLiveSessionUser("seed-" + String(i), { id: "seed-" + String(i), active: true });
  }
}

function rememberLiveSessionUser(userId: string, user: LiveSessionUser | null) {
  const now = Date.now();
  boundTtlCache(userTtlCache, now, liveSessionTtlMs());
  userTtlCache.set(userId, { at: now, user: user });
}

async function queryLiveSessionUser(userId: string): Promise<LiveSessionUser | null> {
  try {
    if (queryFailureForTests) throw queryFailureForTests;
    const sql = getSql();
    const rows = await sql`
    SELECT id, active
    FROM public.users
    WHERE CAST(id AS text) = ${userId}
    LIMIT 1
  `;
    const row = rows && rows[0] ? (rows[0] as Record<string, unknown>) : null;
    if (!row) return null;
    const id = str(row.id);
    if (!id) return null;
    return {
      id: id,
      active: row.active == null ? true : boolish(row.active),
    };
  } catch (e) {
    if (e instanceof TenantAuthError) throw e;
    throw new TenantAuthError(503, SESSION_USER_UNAVAILABLE);
  }
}

/** Hits the SQL lookup (bypasses test hooks) so 503 wrapping can be asserted. */
export async function queryLiveSessionUserForTests(userId: string) {
  return queryLiveSessionUser(userId);
}

async function resolveLiveSessionUser(userId: string): Promise<LiveSessionUser | null> {
  const override = findLiveSessionUserOverrideFn();
  if (override) return override(userId);
  const injected = findLiveSessionUserTestFn();
  if (injected) return injected(userId);
  const now = Date.now();
  const hit = userTtlCache.get(userId);
  if (hit && now - hit.at <= liveSessionTtlMs()) return hit.user;
  const existing = userInflight.get(userId);
  if (existing) return existing;
  const pending = (async function () {
    const user = await queryLiveSessionUser(userId);
    rememberLiveSessionUser(userId, user);
    return user;
  })();
  userInflight.set(userId, pending);
  try {
    return await pending;
  } finally {
    userInflight.delete(userId);
  }
}

/** JWT / session user check. Cached when the request entered runWithLiveSessionUserRequestCache. */
export async function lookupLiveSessionUser(userId: string): Promise<LiveSessionUser | null> {
  const id = str(userId);
  if (!id) return null;
  const cache = requestLiveSessionUserCache();
  if (cache && cache.has(id)) return cache.get(id) as Promise<LiveSessionUser | null>;
  const pending = resolveLiveSessionUser(id);
  if (cache) cache.set(id, pending);
  return pending;
}

/** Missing or inactive users are 401 — the JWT is no longer valid. */
export async function assertLiveSessionUser(userId: string): Promise<LiveSessionUser> {
  const id = str(userId);
  if (!id) {
    throw new TenantAuthError(401, "Unauthorized");
  }
  return runWithLiveSessionUserRequestCache(async function () {
    const live = await lookupLiveSessionUser(id);
    if (!live || !live.active) {
      throw new TenantAuthError(401, "Unauthorized");
    }
    return live;
  });
}
