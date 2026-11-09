/**
 * Sign-out cookie contract.
 *
 * Logout expires session cookies with a small header set, hard-navigates to
 * /login, and never writes the Demo cookie during sign-out. A host-only 120s
 * marker is set ONLY by /api/auth/logout so a leftover JWT cannot bounce
 * GET /login → `/` or authenticate GET `/` (Demo's JWT is large enough to
 * chunk past `.1`, and Auth.js SessionStore joins every session-token*
 * cookie that still has a value).
 */

import { DEMO_COOKIE } from "../demo/persist";
import { withCurrentYearFilter } from "../years";

export const SIGN_OUT_PATH = "/api/auth/logout";
export const SIGN_OUT_REDIRECT = "/login";
/** RSC cannot clear Auth.js cookies; inactive users land here so a Route Handler can. */
export const LOGIN_EXPIRED_PATH = "/login/expired";
export const SIGNED_OUT_COOKIE = "askmike-signed-out";
export const SIGNED_OUT_MAX_AGE = 120;

/** Auth.js v5 cookie bases. v4 `next-auth.*` names are unused here. */
export const AUTHJS_COOKIE_BASES = [
  "authjs.session-token",
  "authjs.callback-url",
  "authjs.csrf-token",
  "authjs.pkce.code_verifier",
  "authjs.state",
] as const;

const SECURE_PREFIXES = ["", "__Secure-"] as const;
/** Auth.js CHUNK_SIZE is 3936. Demo JWT needs at least `.2`; request leftovers go higher. */
const SESSION_CHUNKS = ["", ".0", ".1", ".2"] as const;
export const SESSION_TOKEN_COOKIE_NAME_RE = /authjs\.session-token(\.\d+)?$/;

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
 * Login-gate redirects. The signed-out marker suppresses the GET /login
 * leftover-JWT bounce. POST /login and /login/continue ignore it.
 * GET `/` is handled by signedOutBlocksPath — this function only sees /login*.
 */
export function loginGateRedirect(opts: {
  path: string;
  method?: string;
  loggedIn: boolean;
  tenantId?: string | null;
  tenantSelection?: string | null;
  signedOut: boolean;
}): string | null {
  const path = String(opts.path || "");
  const method = String(opts.method || "GET").toUpperCase();
  if (!path.startsWith("/login")) return null;
  if (path.startsWith(LOGIN_EXPIRED_PATH)) return null;
  if (path.startsWith("/login/select-tenant") || path.startsWith("/login/continue")) {
    return opts.loggedIn ? null : "/login";
  }
  if (method !== "GET") return null;
  if (opts.signedOut) return null;
  const selection = String(opts.tenantSelection || "")
    .trim()
    .toLowerCase();
  if (opts.loggedIn && (String(opts.tenantId || "").trim() || selection === "all")) {
    return withCurrentYearFilter("/");
  }
  if (opts.loggedIn) return "/login/select-tenant";
  return null;
}

/**
 * Leftover JWT after logout must not authenticate the app. Marker only used
 * to hide GET /login on 251f846 — GET `/` still trusted req.auth. Demo fails
 * here because its chunked session-token.2+ cookie survives logout.
 *
 * Continue and POST /login stay open so a real credentials login can finish.
 */
export function signedOutBlocksPath(opts: {
  path: string;
  method?: string;
  signedOut: boolean;
}): boolean {
  if (!opts.signedOut) return false;
  const path = String(opts.path || "");
  const method = String(opts.method || "GET").toUpperCase();
  if (path.startsWith("/login/continue")) return false;
  if (path.startsWith(LOGIN_EXPIRED_PATH)) return false;
  if (path.startsWith("/login/select-tenant")) return true;
  if (path.startsWith("/login")) return false;
  if (method === "OPTIONS") return false;
  return true;
}

export function isAuthSessionPath(path: string): boolean {
  const clean = String(path || "").split("?")[0].replace(/\/+$/, "");
  return clean === "/api/auth/session" || clean.endsWith("/api/auth/session");
}

/** GET /api/auth/session + marker must return {} so SessionProvider cannot mint a rolling Demo JWT. */
export function shouldReturnEmptyAuthSession(opts: {
  path: string;
  method?: string;
  cookieHeader?: string | null;
}): boolean {
  const method = String(opts.method || "GET").toUpperCase();
  if (method !== "GET") return false;
  if (!isAuthSessionPath(opts.path)) return false;
  return hasSignedOutMarkerFromCookieHeader(opts.cookieHeader);
}

/** Registrable apex for leftover Domain= cookies. Skip Vercel / localhost. */
export function apexFromHost(hostHeader: string | null | undefined): string | undefined {
  const host = String(hostHeader || "").split(":")[0].trim().toLowerCase();
  if (!host || host === "localhost" || host.indexOf(".") < 0) return undefined;
  if (host === "vercel.app" || host.endsWith(".vercel.app")) return undefined;
  if (host.endsWith(".localhost")) return undefined;
  const parts = host.split(".");
  if (parts.length < 2) return undefined;
  return parts.slice(-2).join(".");
}

export function isSessionTokenCookieName(name: string): boolean {
  return name.indexOf("authjs.session-token") >= 0;
}

export function requestSessionTokenCookieNames(header: string | null | undefined): string[] {
  const jar = parseCookieHeader(header);
  const names: string[] = [];
  const seen: Record<string, boolean> = {};
  const keys = Object.keys(jar);
  for (let i = 0; i < keys.length; i++) {
    const name = keys[i];
    if (!SESSION_TOKEN_COOKIE_NAME_RE.test(name)) continue;
    if (seen[name]) continue;
    seen[name] = true;
    names.push(name);
  }
  return names;
}

export function authCookieNamesToClear(cookieHeader?: string | null): string[] {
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
    if (base.indexOf("csrf-token") >= 0) add("__Host-authjs.csrf-token");
  }
  add(DEMO_COOKIE);
  const extra = requestSessionTokenCookieNames(cookieHeader);
  for (let i = 0; i < extra.length; i++) add(extra[i]);
  return names;
}

function expireSpec(
  name: string,
  opts?: { secure?: boolean; httpOnly?: boolean; domain?: string }
): SignOutCookieSpec {
  const spec: SignOutCookieSpec = {
    name: name,
    value: "",
    path: "/",
    maxAge: 0,
    sameSite: "Lax",
  };
  if (opts && opts.secure) spec.secure = true;
  if (opts && opts.httpOnly) spec.httpOnly = true;
  if (opts && opts.domain) spec.domain = opts.domain;
  return spec;
}

function defaultExpireFlags(name: string): { secure?: boolean; httpOnly?: boolean } {
  if (name === DEMO_COOKIE) return {};
  const sessionOrCsrf = name.indexOf("session-token") >= 0 || name.indexOf("csrf-token") >= 0;
  const prefixed = name.indexOf("__Secure-") === 0 || name.indexOf("__Host-") === 0;
  return {
    secure: !!(prefixed || sessionOrCsrf),
    httpOnly: sessionOrCsrf || undefined,
  };
}

/**
 * One host-only expire per cookie name. Session-token names also get
 * Domain=<apex> (askmike.tools on prod) and a non-Secure variant for the
 * non-__Secure name, so a leftover Demo session in a long-lived profile dies.
 */
export function sessionExpireCookieSpecs(host?: string | null, cookieHeader?: string | null): SignOutCookieSpec[] {
  const specs: SignOutCookieSpec[] = [];
  const names = authCookieNamesToClear(cookieHeader);
  const apex = apexFromHost(host);
  for (let i = 0; i < names.length; i++) {
    const name = names[i];
    const flags = defaultExpireFlags(name);
    specs.push(expireSpec(name, flags));
    if (!isSessionTokenCookieName(name)) continue;
    if (apex) specs.push(expireSpec(name, { secure: flags.secure, httpOnly: flags.httpOnly, domain: apex }));
    if (name.indexOf("__Secure-") === 0 || name.indexOf("__Host-") === 0) continue;
    specs.push(expireSpec(name, { httpOnly: flags.httpOnly }));
    if (apex) specs.push(expireSpec(name, { httpOnly: flags.httpOnly, domain: apex }));
  }
  return specs;
}

/** Host-only marker. Logout and /login/expired are the writers. */
export function signedOutMarkerSetSpecs(): SignOutCookieSpec[] {
  return [
    {
      name: SIGNED_OUT_COOKIE,
      value: "1",
      path: "/",
      maxAge: SIGNED_OUT_MAX_AGE,
      sameSite: "Lax",
    },
  ];
}

/** Host-only expire. cookies().set can only keep one entry per name. */
export function hostOnlyMarkerExpireSpecs(): SignOutCookieSpec[] {
  return [
    {
      name: SIGNED_OUT_COOKIE,
      value: "",
      path: "/",
      maxAge: 0,
      sameSite: "Lax",
    },
  ];
}

/** Host-only plus at most one Domain=<apex> leftover expire. No www / legal variants. */
export function signedOutMarkerClearSpecs(host?: string | null): SignOutCookieSpec[] {
  const specs = hostOnlyMarkerExpireSpecs();
  const apex = apexFromHost(host);
  if (apex) {
    specs.push({
      name: SIGNED_OUT_COOKIE,
      value: "",
      path: "/",
      maxAge: 0,
      sameSite: "Lax",
      domain: apex,
    });
  }
  return specs;
}

export function signOutCookieSpecs(opts?: {
  host?: string | null;
  setMarker?: boolean;
  cookieHeader?: string | null;
}): SignOutCookieSpec[] {
  const specs = sessionExpireCookieSpecs(opts && opts.host, opts && opts.cookieHeader);
  if (opts && opts.setMarker) {
    const marker = signedOutMarkerSetSpecs();
    for (let i = 0; i < marker.length; i++) specs.push(marker[i]);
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

export function signOutSetCookieHeaders(opts?: {
  host?: string | null;
  setMarker?: boolean;
  cookieHeader?: string | null;
}): string[] {
  const specs = signOutCookieSpecs(opts);
  const lines: string[] = [];
  for (let i = 0; i < specs.length; i++) lines.push(formatSetCookie(specs[i]));
  return lines;
}

export function setCookieHeaderBytes(lines: string[]): number {
  let n = 0;
  for (let i = 0; i < lines.length; i++) {
    n += "Set-Cookie: ".length + lines[i].length + 2;
  }
  return n;
}

export function applySetCookieSpecsToHeaders(
  headers: { append(name: string, value: string): void },
  specs: SignOutCookieSpec[]
) {
  for (let i = 0; i < specs.length; i++) headers.append("Set-Cookie", formatSetCookie(specs[i]));
}

export function applySignOutCookiesToHeaders(
  headers: { append(name: string, value: string): void },
  opts?: { host?: string | null; setMarker?: boolean; cookieHeader?: string | null }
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

export function expireSignedOutMarkerInStore(store: CookieStoreLike) {
  applyCookieSpecsToStore(store, hostOnlyMarkerExpireSpecs());
}

export function isLiveSessionSetCookie(line: string): boolean {
  const text = String(line || "");
  if (text.indexOf("authjs.session-token") < 0) return false;
  if (/Max-Age=0/i.test(text)) return false;
  const pair = text.split(";")[0];
  const eq = pair.indexOf("=");
  if (eq < 0) return false;
  return pair.slice(eq + 1).trim().length > 0;
}

/** Drop rolling JWT Set-Cookie that Auth.js middleware copies onto GET /login and GET /. */
export function dropLiveSessionCookies(headers: {
  getSetCookie?: () => string[];
  get: (name: string) => string | null;
  delete: (name: string) => void;
  append: (name: string, value: string) => void;
}) {
  const cookies =
    typeof headers.getSetCookie === "function"
      ? headers.getSetCookie()
      : String(headers.get("set-cookie") || "")
          .split(/,(?=\s*[^;]+=)/)
          .map(function (part) {
            return part.trim();
          })
          .filter(Boolean);
  if (!cookies.length) return;
  headers.delete("set-cookie");
  for (let i = 0; i < cookies.length; i++) {
    if (isLiveSessionSetCookie(cookies[i])) continue;
    headers.append("Set-Cookie", cookies[i]);
  }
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

export function parseCookieHeader(header: string | null | undefined): Record<string, string> {
  const jar: Record<string, string> = {};
  const parts = String(header || "").split(";");
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i].trim();
    if (!part) continue;
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    const name = part.slice(0, eq).trim();
    if (!name) continue;
    jar[name] = part.slice(eq + 1);
  }
  return jar;
}

/** Drop names logout expires. Leftover Demo session-token.2 was the 251f846 hole. */
export function cookiesAfterLogoutClear(header: string | null | undefined): Record<string, string> {
  const jar = parseCookieHeader(header);
  const clear: Record<string, boolean> = {};
  const names = authCookieNamesToClear(header);
  for (let i = 0; i < names.length; i++) clear[names[i]] = true;
  const surviving: Record<string, string> = {};
  const keys = Object.keys(jar);
  for (let i = 0; i < keys.length; i++) {
    const name = keys[i];
    if (clear[name]) continue;
    if (!String(jar[name] || "").trim()) continue;
    surviving[name] = jar[name];
  }
  return surviving;
}

/**
 * Same join as Auth.js SessionStore.value: every cookie whose name starts with
 * a session-token prefix, sorted by numeric suffix.
 */
export function joinSessionTokenCookies(jar: Record<string, string>): string {
  const chunks: { name: string; value: string }[] = [];
  const keys = Object.keys(jar);
  for (let i = 0; i < keys.length; i++) {
    const name = keys[i];
    if (name.indexOf("authjs.session-token") < 0) continue;
    if (!String(jar[name] || "").trim()) continue;
    chunks.push({ name: name, value: jar[name] });
  }
  chunks.sort(function (a, b) {
    const aSuffix = parseInt(a.name.split(".").pop() || "0", 10);
    const bSuffix = parseInt(b.name.split(".").pop() || "0", 10);
    const aNum = isNaN(aSuffix) ? 0 : aSuffix;
    const bNum = isNaN(bSuffix) ? 0 : bSuffix;
    return aNum - bNum;
  });
  let joined = "";
  for (let i = 0; i < chunks.length; i++) joined += chunks[i].value;
  return joined;
}

export function leftoverSessionTokenAfterLogout(header: string | null | undefined): string {
  return joinSessionTokenCookies(cookiesAfterLogoutClear(header));
}
