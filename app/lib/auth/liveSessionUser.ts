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
import { emailSessionStillValid, lookupEmailSessionKeep } from "./sessionEpoch";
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

export type AuthSessionLike = {
  user?: unknown;
  expires?: unknown;
};

/** Empty payload so GET /api/auth/session does not return a user. */
export function emptyAuthSession<T extends AuthSessionLike>(session?: T | null): T {
  const expires = session && session.expires != null ? String(session.expires) : "";
  return { expires: expires } as T;
}

function sessionUserId(session: AuthSessionLike | null | undefined) {
  const user = session && session.user && typeof session.user === "object" ? (session.user as { userId?: unknown }) : null;
  return user && user.userId != null ? str(user.userId) : "";
}

function tokenUserId(token: object) {
  const rec = token as { userId?: unknown };
  return rec.userId != null ? str(rec.userId) : "";
}

/**
 * Auth.js session callback: inactive or deleted users get an empty session.
 * Lookup failures keep the JWT snapshot so a DB blip does not log everyone out.
 */
export async function sessionIfLiveUser<T extends AuthSessionLike>(session: T): Promise<T> {
  const userId = sessionUserId(session);
  if (!userId) return session;
  try {
    const live = await lookupLiveSessionUser(userId);
    if (!live || !live.active) return emptyAuthSession(session);
    return session;
  } catch {
    return session;
  }
}

/**
 * Auth.js jwt callback: inactive or deleted users invalidate the token.
 * Lookup failures keep the token (same fail-open as sessionIfLiveUser).
 */
export async function jwtTokenIfLiveUser<T extends object>(token: T): Promise<T | null> {
  const userId = tokenUserId(token);
  if (!userId) return token;
  try {
    const live = await lookupLiveSessionUser(userId);
    if (!live || !live.active) return null;
    const rec = token as { sid?: unknown; iat?: unknown };
    const sid = rec.sid != null ? str(rec.sid) : "";
    const iatRaw = typeof rec.iat === "number" ? rec.iat : Number(rec.iat);
    const iatSec = Number.isFinite(iatRaw) ? iatRaw : 0;
    let keep = null;
    try {
      keep = await lookupEmailSessionKeep(userId);
    } catch {
      keep = null;
    }
    if (!emailSessionStillValid({ sid: sid, iatSec: iatSec, keep: keep })) return null;
    return token;
  } catch {
    return token;
  }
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
