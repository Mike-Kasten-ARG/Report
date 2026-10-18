/**
 * Sign-out cookie contract.
 *
 * Root fix: expire every Auth.js / Demo Mode cookie variant, hard-navigate to
 * /login, and never `cookies().set()` the demo flag during sign-out or without
 * a session token. A short host-only signed-out marker is set ONLY by
 * `/api/auth/logout` so a racing leftover JWT cannot bounce GET /login → `/`.
 * Successful login expires every marker variant (including leftover Domain=
 * copies from older builds).
 */

import { DEMO_COOKIE } from "../demo/persist";
import { LEGAL_PUBLIC_SITE } from "../legal/publicPaths";

export const SIGN_OUT_PATH = "/api/auth/logout";
export const SIGN_OUT_REDIRECT = "/login";
export const SIGNED_OUT_COOKIE = "askmike-signed-out";
/** Host-only race window after logout. Not long-lived. */
export const SIGNED_OUT_MAX_AGE = 120;

/** Auth.js v5 (+ v4 legacy) cookies the credentials login path can set. */
export const AUTHJS_COOKIE_BASES = [
  "authjs.session-token",
  "authjs.callback-url",
  "authjs.csrf-token",
  "authjs.pkce.code_verifier",
  "authjs.state",
  "next-auth.session-token",
  "next-auth.callback-url",
  "next-auth.csrf-token",
] as const;

const SECURE_PREFIXES = ["", "__Secure-", "__Host-"] as const;
const SESSION_CHUNKS = ["", ".0", ".1", ".2"] as const;

export type SignOutCookieSpec = {
  name: string;
  value: string;
  path: string;
  maxAge: number;
  sameSite: "Lax";
  secure?: boolean;
  httpOnly?: boolean;
  domain?: string;
};

export type CookieStoreLike = {
  set: (
    name: string,
    value: string,
    options: {
      path?: string;
      maxAge?: number;
      sameSite?: "lax" | "strict" | "none";
      secure?: boolean;
      httpOnly?: boolean;
      domain?: string;
      expires?: Date;
    }
  ) => unknown;
};

export function hasSignedOutMarker(value: string | null | undefined): boolean {
  return String(value == null ? "" : value).trim() === "1";
}

export function hasSignedOutMarkerFromCookieHeader(header: string | null | undefined): boolean {
  const parts = String(header || "").split(";");
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i].trim();
    if (part.indexOf(SIGNED_OUT_COOKIE + "=") !== 0) continue;
    return hasSignedOutMarker(part.slice(SIGNED_OUT_COOKIE.length + 1));
  }
  return false;
}

/**
 * Login-gate redirects. The signed-out marker only suppresses the GET /login
 * leftover-JWT bounce. POST /login and /login/continue ignore it.
 */
export function loginGateRedirect(opts: {
  path: string;
  method?: string;
  loggedIn: boolean;
  tenantId?: string | null;
  signedOut: boolean;
}): string | null {
  const path = String(opts.path || "");
  const method = String(opts.method || "GET").toUpperCase();
  if (!path.startsWith("/login")) return null;
  if (path.startsWith("/login/select-tenant") || path.startsWith("/login/continue")) {
    return opts.loggedIn ? null : "/login";
  }
  if (method !== "GET") return null;
  if (opts.signedOut) return null;
  if (opts.loggedIn && String(opts.tenantId || "").trim()) return "/";
  if (opts.loggedIn) return "/login/select-tenant";
  return null;
}

export function cookieHostsFor(hostHeader: string | null | undefined): (string | undefined)[] {
  const host = String(hostHeader || "").split(":")[0].trim().toLowerCase();
  const out: (string | undefined)[] = [undefined];
  if (!host || host === "localhost" || host.indexOf(".") < 0) {
    if (LEGAL_PUBLIC_SITE && LEGAL_PUBLIC_SITE.indexOf(".") > 0) {
      pushUnique(out, LEGAL_PUBLIC_SITE);
      pushUnique(out, "." + LEGAL_PUBLIC_SITE);
      pushUnique(out, "www." + LEGAL_PUBLIC_SITE);
    }
    return out;
  }
  pushUnique(out, host);
  const parts = host.split(".");
  const apex = parts.length >= 2 ? parts.slice(-2).join(".") : host;
  if (apex) {
    pushUnique(out, apex);
    pushUnique(out, "." + apex);
    pushUnique(out, "www." + apex);
  }
  if (LEGAL_PUBLIC_SITE && LEGAL_PUBLIC_SITE.indexOf(".") > 0) {
    pushUnique(out, LEGAL_PUBLIC_SITE);
    pushUnique(out, "." + LEGAL_PUBLIC_SITE);
    pushUnique(out, "www." + LEGAL_PUBLIC_SITE);
  }
  return out;
}

function pushUnique(out: (string | undefined)[], value: string) {
  if (out.indexOf(value) >= 0) return;
  out.push(value);
}

export function authCookieNamesToClear(): string[] {
  const names: string[] = [];
  const seen: Record<string, boolean> = {};
  function add(name: string) {
    if (seen[name]) return;
    seen[name] = true;
    names.push(name);
  }
  for (let i = 0; i < AUTHJS_COOKIE_BASES.length; i++) {
    const base = AUTHJS_COOKIE_BASES[i];
    const chunked = base.indexOf("session-token") >= 0;
    const suffixes = chunked ? SESSION_CHUNKS : ([""] as const);
    for (let p = 0; p < SECURE_PREFIXES.length; p++) {
      for (let s = 0; s < suffixes.length; s++) {
        add(SECURE_PREFIXES[p] + base + suffixes[s]);
      }
    }
  }
  add(DEMO_COOKIE);
  return names;
}

function expireAttrs(name: string): { secure?: boolean; httpOnly?: boolean }[] {
  if (name === DEMO_COOKIE) {
    return [{}, { secure: true }];
  }
  if (name.indexOf("__Host-") === 0) {
    return [{ secure: true, httpOnly: true }];
  }
  if (name.indexOf("__Secure-") === 0) {
    return [{ secure: true, httpOnly: true }, { secure: true }];
  }
  if (name.indexOf("session-token") >= 0 || name.indexOf("csrf-token") >= 0) {
    return [{ httpOnly: true }, { secure: true, httpOnly: true }];
  }
  return [{}, { secure: true }];
}

export function sessionExpireCookieSpecs(host?: string | null): SignOutCookieSpec[] {
  const specs: SignOutCookieSpec[] = [];
  const names = authCookieNamesToClear();
  const hosts = cookieHostsFor(host);
  for (let i = 0; i < names.length; i++) {
    const name = names[i];
    const attrs = expireAttrs(name);
    const hostOnly = name.indexOf("__Host-") === 0;
    const domains = hostOnly ? [undefined] : hosts;
    for (let a = 0; a < attrs.length; a++) {
      for (let d = 0; d < domains.length; d++) {
        specs.push({
          name: name,
          value: "",
          path: "/",
          maxAge: 0,
          sameSite: "Lax",
          secure: attrs[a].secure,
          httpOnly: attrs[a].httpOnly,
          domain: domains[d],
        });
      }
    }
  }
  return specs;
}

/** Host-only marker. Logout is the only writer. */
export function signedOutMarkerSetSpecs(): SignOutCookieSpec[] {
  return [
    {
      name: SIGNED_OUT_COOKIE,
      value: "1",
      path: "/",
      maxAge: SIGNED_OUT_MAX_AGE,
      sameSite: "Lax",
    },
    {
      name: SIGNED_OUT_COOKIE,
      value: "1",
      path: "/",
      maxAge: SIGNED_OUT_MAX_AGE,
      sameSite: "Lax",
      secure: true,
    },
  ];
}

/** Expire host-only and every Domain= leftover from older builds. */
export function signedOutMarkerClearSpecs(host?: string | null): SignOutCookieSpec[] {
  const specs: SignOutCookieSpec[] = [];
  const hosts = cookieHostsFor(host);
  for (let h = 0; h < hosts.length; h++) {
    specs.push({
      name: SIGNED_OUT_COOKIE,
      value: "",
      path: "/",
      maxAge: 0,
      sameSite: "Lax",
      domain: hosts[h],
    });
    specs.push({
      name: SIGNED_OUT_COOKIE,
      value: "",
      path: "/",
      maxAge: 0,
      sameSite: "Lax",
      secure: true,
      domain: hosts[h],
    });
  }
  return specs;
}

export function signOutCookieSpecs(opts?: {
  host?: string | null;
  setMarker?: boolean;
}): SignOutCookieSpec[] {
  const specs = sessionExpireCookieSpecs(opts && opts.host);
  if (opts && opts.setMarker) {
    const marker = signedOutMarkerSetSpecs();
    for (let i = 0; i < marker.length; i++) specs.push(marker[i]);
  }
  return specs;
}

export function successfulLoginSetCookieHeaders(host?: string | null): string[] {
  return signedOutMarkerClearSpecs(host).map(formatSetCookie);
}

export function formatSetCookie(spec: SignOutCookieSpec): string {
  let line = spec.name + "=" + spec.value + "; Path=" + spec.path;
  line += "; Max-Age=" + spec.maxAge;
  if (spec.maxAge === 0) line += "; Expires=Thu, 01 Jan 1970 00:00:00 GMT";
  line += "; SameSite=" + spec.sameSite;
  if (spec.secure) line += "; Secure";
  if (spec.httpOnly) line += "; HttpOnly";
  if (spec.domain) line += "; Domain=" + spec.domain;
  return line;
}

export function signOutSetCookieHeaders(opts?: { host?: string | null; setMarker?: boolean }): string[] {
  const specs = signOutCookieSpecs(opts);
  const lines: string[] = [];
  for (let i = 0; i < specs.length; i++) lines.push(formatSetCookie(specs[i]));
  return lines;
}

export function applySetCookieSpecsToHeaders(
  headers: { append(name: string, value: string): void },
  specs: SignOutCookieSpec[]
) {
  for (let i = 0; i < specs.length; i++) headers.append("Set-Cookie", formatSetCookie(specs[i]));
}

export function applySignOutCookiesToHeaders(
  headers: { append(name: string, value: string): void },
  opts?: { host?: string | null; setMarker?: boolean }
) {
  applySetCookieSpecsToHeaders(headers, signOutCookieSpecs(opts));
}

export function applySignedOutMarkerExpireToHeaders(
  headers: { append(name: string, value: string): void },
  host?: string | null
) {
  applySetCookieSpecsToHeaders(headers, signedOutMarkerClearSpecs(host));
}

export function applyCookieSpecsToStore(store: CookieStoreLike, specs: SignOutCookieSpec[]) {
  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i];
    const options: {
      path: string;
      maxAge: number;
      sameSite: "lax";
      secure?: boolean;
      httpOnly?: boolean;
      domain?: string;
      expires?: Date;
    } = {
      path: spec.path,
      maxAge: spec.maxAge,
      sameSite: "lax",
    };
    if (spec.maxAge === 0) options.expires = new Date(0);
    if (spec.secure) options.secure = true;
    if (spec.httpOnly) options.httpOnly = true;
    if (spec.domain) options.domain = spec.domain;
    store.set(spec.name, spec.value, options);
  }
}

/** Login / continue / jwt-on-user must expire every leftover Domain= marker. */
export function expireSignedOutMarkerInStore(store: CookieStoreLike, host?: string | null) {
  applyCookieSpecsToStore(store, signedOutMarkerClearSpecs(host));
}

export function safeSignOutRedirect(raw: string | null | undefined): string {
  const value = String(raw || "").trim();
  if (value === SIGN_OUT_REDIRECT || value.indexOf(SIGN_OUT_REDIRECT + "?") === 0) return value;
  return SIGN_OUT_REDIRECT;
}

export function jwtMayWriteDemoCookie(opts: {
  hasUser?: boolean;
  trigger?: string;
  userId?: unknown;
  username?: unknown;
}): boolean {
  const id = String(opts.userId == null ? "" : opts.userId).trim();
  const name = String(opts.username == null ? "" : opts.username).trim();
  if (!opts.hasUser && !id && !name) return false;
  return !!opts.hasUser || opts.trigger === "update";
}
