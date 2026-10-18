/**
 * Sign-out cookie contract.
 *
 * Auth.js JWT sessions are host-only cookies (`authjs.session-token` in HTTP
 * and `__Secure-authjs.session-token` on HTTPS). Demo Mode also writes
 * `mcubed-demo-mode` from the JWT callback and from `document.cookie`.
 * A leftover session cookie after Sign out bounces `/login` → `/`.
 *
 * Expire every name/path/domain/secure/sameSite variant that login and Demo
 * Mode actually set, then stamp a signed-out marker so a racing
 * `GET /api/auth/session` cannot revive the JWT.
 */

import { DEMO_COOKIE } from "../demo/persist";
import { LEGAL_PUBLIC_SITE } from "../legal/publicPaths";

export const SIGN_OUT_PATH = "/api/auth/logout";
export const SIGN_OUT_REDIRECT = "/login";
export const SIGNED_OUT_COOKIE = "askmike-signed-out";
export const SIGNED_OUT_MAX_AGE = 60 * 60 * 24 * 7;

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

/** `/login` must stay on the form after an explicit sign-out, even with a leftover JWT. */
export function loginGateRedirect(opts: {
  path: string;
  loggedIn: boolean;
  tenantId?: string | null;
  signedOut: boolean;
}): string | null {
  const path = String(opts.path || "");
  if (!path.startsWith("/login")) return null;
  if (path.startsWith("/login/select-tenant") || path.startsWith("/login/continue")) {
    return opts.loggedIn && !opts.signedOut ? null : "/login";
  }
  if (opts.signedOut) return null;
  if (opts.loggedIn && String(opts.tenantId || "").trim()) return "/";
  if (opts.loggedIn) return "/login/select-tenant";
  return null;
}

export function authSessionShouldReturnEmpty(opts: { signedOut: boolean; pathname?: string }): boolean {
  if (!opts.signedOut) return false;
  const path = String(opts.pathname || "/api/auth/session");
  if (isAuthjsSignInPath(path)) return false;
  return isAuthjsSessionPath(path) || isAuthjsSignOutPath(path);
}

export function isAuthjsSessionPath(pathname: string): boolean {
  return pathname === "/api/auth/session" || pathname.indexOf("/api/auth/session") === 0;
}

export function isAuthjsSignOutPath(pathname: string): boolean {
  return pathname === "/api/auth/signout" || pathname.indexOf("/api/auth/signout") === 0;
}

export function isAuthjsSignInPath(pathname: string): boolean {
  return (
    pathname === "/api/auth/signin" ||
    pathname.indexOf("/api/auth/signin") === 0 ||
    pathname.indexOf("/api/auth/callback") === 0
  );
}

export function cookieHostsFor(hostHeader: string | null | undefined): (string | undefined)[] {
  const host = String(hostHeader || "").split(":")[0].trim().toLowerCase();
  const out: (string | undefined)[] = [undefined];
  if (!host || host === "localhost" || host.indexOf(".") < 0) return out;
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

export function signOutCookieSpecs(opts?: {
  host?: string | null;
  setMarker?: boolean;
}): SignOutCookieSpec[] {
  const specs: SignOutCookieSpec[] = [];
  const names = authCookieNamesToClear();
  const hosts = cookieHostsFor(opts && opts.host);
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
  if (opts && opts.setMarker) {
    const markerHosts = cookieHostsFor(opts.host);
    for (let h = 0; h < markerHosts.length; h++) {
      specs.push({
        name: SIGNED_OUT_COOKIE,
        value: "1",
        path: "/",
        maxAge: SIGNED_OUT_MAX_AGE,
        sameSite: "Lax",
        domain: markerHosts[h],
      });
      specs.push({
        name: SIGNED_OUT_COOKIE,
        value: "1",
        path: "/",
        maxAge: SIGNED_OUT_MAX_AGE,
        sameSite: "Lax",
        secure: true,
        domain: markerHosts[h],
      });
    }
  }
  return specs;
}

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

export function applySignOutCookiesToHeaders(
  headers: { append(name: string, value: string): void },
  opts?: { host?: string | null; setMarker?: boolean }
) {
  const lines = signOutSetCookieHeaders(opts);
  for (let i = 0; i < lines.length; i++) headers.append("Set-Cookie", lines[i]);
}

export function safeSignOutRedirect(raw: string | null | undefined): string {
  const value = String(raw || "").trim();
  if (value === SIGN_OUT_REDIRECT || value.indexOf(SIGN_OUT_REDIRECT + "?") === 0) return value;
  return SIGN_OUT_REDIRECT;
}
