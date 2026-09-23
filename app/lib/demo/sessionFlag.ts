import { parseDemoFlag } from "./persist";

/**
 * Read demoMode from an Auth.js session-update payload.
 *
 * next-auth 5.0.0-beta.25 may pass the client `update()` object as:
 *   { demoMode: false }
 *   { data: { demoMode: false } }
 *   { user: { demoMode: false } }
 * Using `!!value` would treat the string "false" as on.
 */
export function demoFlagFromUpdatePayload(session: unknown): boolean | undefined {
  if (!session || typeof session !== "object") return undefined;
  const rec = session as Record<string, unknown>;
  if ("demoMode" in rec) return parseDemoFlag(rec.demoMode);
  const data = rec.data;
  if (data && typeof data === "object" && "demoMode" in data) {
    return parseDemoFlag((data as Record<string, unknown>).demoMode);
  }
  const user = rec.user;
  if (user && typeof user === "object" && "demoMode" in user) {
    return parseDemoFlag((user as Record<string, unknown>).demoMode);
  }
  return undefined;
}

export type ResolveDemoModeInput = {
  isMaster: boolean;
  /** Forced customer-demo login — overlay always on, toggle ignored. */
  forceDemo?: boolean;
  tokenDemoMode?: unknown;
  trigger?: string;
  session?: unknown;
  /** Raw `mcubed-demo-mode` cookie. Empty / missing falls back to the JWT. */
  cookieValue?: string | null;
};

export type ResolveDemoModeResult = {
  demoMode: boolean;
  /** Caller must persist "0" or "1" — never delete, or a stale JWT snaps back on. */
  shouldWriteCookie: boolean;
};

/**
 * Forced demo login: overlay always on. Cookie 0 from a prior Master session
 * is overwritten so first paint does not flash Y&B. Updates cannot turn it off.
 */
export function resolveForcedDemoMode(input: Pick<ResolveDemoModeInput, "cookieValue">): ResolveDemoModeResult {
  const raw = input.cookieValue;
  const present = raw != null && String(raw).trim() !== "";
  const cookieOn = present && parseDemoFlag(raw);
  return { demoMode: true, shouldWriteCookie: !cookieOn };
}

/**
 * Session Demo Mode. Forced demo users stay on. Masters keep cookie / JWT toggle.
 */
export function resolveSessionDemoMode(input: ResolveDemoModeInput): ResolveDemoModeResult {
  if (input.forceDemo) return resolveForcedDemoMode(input);
  return resolveMasterDemoMode(input);
}

/**
 * Master Demo Mode source of truth.
 *
 * 1. Explicit session `update()` wins (and must be written to the cookie).
 * 2. Else a present cookie wins — Auth.js may return demoMode:false on POST
 *    while leaving the JWT cookie at true; GET must not revive ON from JWT.
 * 3. Else the JWT flag.
 * Non-master (and non-forced) is always off.
 */
export function resolveMasterDemoMode(input: ResolveDemoModeInput): ResolveDemoModeResult {
  if (input.forceDemo) return resolveForcedDemoMode(input);
  if (!input.isMaster) {
    const fromUpdate = input.trigger === "update" ? demoFlagFromUpdatePayload(input.session) : undefined;
    return { demoMode: false, shouldWriteCookie: fromUpdate !== undefined };
  }
  if (input.trigger === "update") {
    const fromUpdate = demoFlagFromUpdatePayload(input.session);
    if (fromUpdate !== undefined) {
      return { demoMode: fromUpdate, shouldWriteCookie: true };
    }
  }
  if (input.cookieValue != null && String(input.cookieValue).trim() !== "") {
    return { demoMode: parseDemoFlag(input.cookieValue), shouldWriteCookie: false };
  }
  return { demoMode: parseDemoFlag(input.tokenDemoMode), shouldWriteCookie: false };
}

export function demoCookieStoreValue(enabled: boolean): "1" | "0" {
  return enabled ? "1" : "0";
}

/**
 * Client Demo Mode — same order as the JWT callback.
 * Cookie/storage `1`/`0` wins over a stale session.user.demoMode.
 * Hint covers first paint when the cookie has not been read yet.
 */
export function resolveClientDemoMode(input: {
  isMaster: boolean;
  forceDemo?: boolean;
  sessionDemoMode?: boolean;
  hint?: boolean;
  cookieValue?: string | null;
  pending?: boolean;
}): boolean {
  if (input.forceDemo) return true;
  if (input.pending) {
    // Layout hint already ORs forceDemo. Trust it so a leftover Master cookie 0
    // cannot hide DEMO chrome before the session hydrates.
    if (input.hint) return true;
    if (input.cookieValue != null && String(input.cookieValue).trim() !== "") {
      return parseDemoFlag(input.cookieValue);
    }
    return parseDemoFlag(input.sessionDemoMode);
  }
  if (!input.isMaster) return false;
  const resolved = resolveMasterDemoMode({
    isMaster: true,
    tokenDemoMode: input.sessionDemoMode,
    cookieValue: input.cookieValue,
  });
  if (input.cookieValue != null && String(input.cookieValue).trim() !== "") {
    return resolved.demoMode;
  }
  return resolved.demoMode || !!input.hint;
}
