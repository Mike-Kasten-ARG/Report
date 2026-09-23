/**
 * User-level forced Demo Mode (`forceDemo`).
 *
 * Dedicated customer-demo logins reuse the same Mike's Supply House overlay as
 * Master Demo Mode. Overlay stays on for the whole session and the toggle is
 * hidden. Masters keep the existing cookie / JWT toggle.
 *
 * Detection (first match wins):
 *   1. Session / JWT flag `forceDemo`
 *   2. Username `Demo` (always, case-insensitive), plus extras from env `DEMO_USERNAMES`
 *
 * Optional DB column `users.force_demo` maps to session `forceDemo` at login.
 * No NTE_* ALTER.
 */

export const DEFAULT_DEMO_USERNAME = "demo";
export const SEEDED_DEMO_USERNAME = "Demo";
export const DEMO_USERNAMES_ENV = "DEMO_USERNAMES";

function str(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

function boolish(value: unknown): boolean {
  if (value === true || value === 1) return true;
  const s = str(value).toLowerCase();
  return s === "t" || s === "true" || s === "1" || s === "yes" || s === "y";
}

/** Comma / space / semicolon list. Always includes the seeded Demo login. */
export function parseDemoUsernames(raw?: string | null): string[] {
  const out: string[] = [DEFAULT_DEMO_USERNAME];
  const seen: Record<string, boolean> = { [DEFAULT_DEMO_USERNAME]: true };
  const text = str(raw);
  if (!text) return out;
  const parts = text.split(/[,;\s]+/);
  for (let i = 0; i < parts.length; i++) {
    const name = parts[i].trim().toLowerCase();
    if (!name || seen[name]) continue;
    seen[name] = true;
    out.push(name);
  }
  return out;
}

export function demoUsernameSet(env: NodeJS.Dict<string> | undefined = typeof process !== "undefined" ? process.env : undefined): Record<string, true> {
  const names = parseDemoUsernames(env ? env[DEMO_USERNAMES_ENV] : "");
  const set: Record<string, true> = {};
  for (let i = 0; i < names.length; i++) set[names[i]] = true;
  return set;
}

export function isForcedDemoUsername(
  username: string,
  env: NodeJS.Dict<string> | undefined = typeof process !== "undefined" ? process.env : undefined
): boolean {
  const name = str(username).toLowerCase();
  if (!name) return false;
  return !!demoUsernameSet(env)[name];
}

export type DemoForceUser = {
  forceDemo?: boolean;
  force_demo?: boolean;
  username?: string | null;
  name?: string | null;
} | null | undefined;

export function isForcedDemoUser(
  user: DemoForceUser,
  env: NodeJS.Dict<string> | undefined = typeof process !== "undefined" ? process.env : undefined
): boolean {
  if (!user) return false;
  if (boolish(user.forceDemo) || boolish(user.force_demo)) return true;
  return isForcedDemoUsername(user.username || user.name || "", env);
}

/** Master toggle only. Forced demo users never see or change the switch. */
export function canToggleDemoMode(
  user: (DemoForceUser & { isMaster?: boolean; is_master?: boolean }) | null | undefined,
  env?: NodeJS.Dict<string>
): boolean {
  if (!user) return false;
  if (isForcedDemoUser(user, env)) return false;
  return !!(user.isMaster || user.is_master);
}
