/**
 * Cookie login for the API sum harness. Uses Auth.js credentials callback.
 * Never logs username/password values. Never follows a cross-origin redirect
 * with cookies or the Vercel bypass secret.
 */

import { LIVE_FETCH_TIMEOUT_MS } from "../api/retry";
import {
  assertSafeToLog,
  isSameOrigin,
  originOf,
  readBaseUrl,
  readCredentials,
  vercelBypassHeaders,
  type E2eUserKey,
} from "../env";
import { stripSecretCookies } from "./ui";

/** Node fetch steps used by Playwright setup. None is a non-GET page request. */
export const SETUP_LOGIN_STEPS: ReadonlyArray<{ method: string; path: string }> = [
  { method: "GET", path: "/api/auth/csrf" },
  { method: "POST", path: "/api/auth/callback/credentials" },
  { method: "GET", path: "/api/auth/session" },
];

export function isNonGetPageRequest(method: string, path: string): boolean {
  const m = String(method || "").toUpperCase();
  if (m === "GET" || m === "HEAD") return false;
  const pathname = String(path || "").split("?")[0];
  return pathname.indexOf("/api/") !== 0 && pathname !== "/api";
}

export function setupLoginNeedsNonGetPageRequest(): boolean {
  for (let i = 0; i < SETUP_LOGIN_STEPS.length; i++) {
    const step = SETUP_LOGIN_STEPS[i];
    if (isNonGetPageRequest(step.method, step.path)) return true;
  }
  return false;
}

export function headersForSameOrigin(
  url: string,
  baseUrl: string,
  extra?: Record<string, string>
): Record<string, string> {
  if (!isSameOrigin(url, baseUrl)) {
    throw new Error("refusing cookies/secret on cross-origin request");
  }
  return Object.assign({}, vercelBypassHeaders(), extra || {});
}

function absoluteUrl(loc: string, current: string, baseUrl: string): string {
  if (!loc) return "";
  if (loc.startsWith("http://") || loc.startsWith("https://")) return loc;
  try {
    return new URL(loc, current || baseUrl).toString();
  } catch {
    return baseUrl + loc;
  }
}

export function assertSameOriginHop(nextUrl: string, baseUrl: string): void {
  if (!isSameOrigin(nextUrl, baseUrl)) {
    throw new Error(
      "cross-origin redirect refused (" + (originOf(nextUrl) || nextUrl) + ")"
    );
  }
}

async function fetchSameOrigin(
  url: string,
  baseUrl: string,
  init: RequestInit,
  hops: number,
  jar?: CookieJar
): Promise<Response> {
  assertSameOriginHop(url, baseUrl);
  const extra = Object.assign({}, (init.headers || {}) as Record<string, string>);
  if (jar) extra.cookie = jar.header();
  const headers = headersForSameOrigin(url, baseUrl, extra);
  const res = await fetch(url, {
    ...init,
    headers: headers,
    redirect: "manual",
    signal: init.signal || AbortSignal.timeout(LIVE_FETCH_TIMEOUT_MS),
  });
  if (jar) jar.absorb(res, baseUrl);
  if (res.status < 300 || res.status >= 400) return res;
  const loc = res.headers.get("location") || "";
  if (!loc) return res;
  if (hops >= 6) throw new Error("too many same-origin redirects");
  const nextUrl = absoluteUrl(loc, url, baseUrl);
  assertSameOriginHop(nextUrl, baseUrl);
  const nextInit: RequestInit = {
    method: "GET",
    headers: {},
    redirect: "manual",
    signal: init.signal,
  };
  return fetchSameOrigin(nextUrl, baseUrl, nextInit, hops + 1, jar);
}

type Cookie = { name: string; value: string; raw: string };

function splitSetCookie(header: string): string[] {
  const out: string[] = [];
  let buf = "";
  const parts = header.split(",");
  for (let i = 0; i < parts.length; i++) {
    const piece = parts[i];
    if (/^\s*[A-Za-z0-9!#$%&'*+\-.^_`|~]+=/.test(piece) && buf) {
      out.push(buf);
      buf = piece;
    } else if (!buf) {
      buf = piece;
    } else {
      buf += "," + piece;
    }
  }
  if (buf) out.push(buf);
  return out;
}

function parseCookie(raw: string): Cookie | null {
  const first = raw.split(";")[0];
  const eq = first.indexOf("=");
  if (eq < 1) return null;
  return {
    name: first.slice(0, eq).trim(),
    value: first.slice(eq + 1).trim(),
    raw: raw,
  };
}

export class CookieJar {
  cookies: Record<string, Cookie> = {};

  absorb(res: Response, baseUrl?: string): void {
    if (baseUrl && res.url && !isSameOrigin(res.url, baseUrl)) return;
    const anyHeaders = res.headers as Headers & { getSetCookie?: () => string[] };
    let lines: string[] = [];
    if (typeof anyHeaders.getSetCookie === "function") {
      lines = anyHeaders.getSetCookie();
    } else {
      const combined = res.headers.get("set-cookie");
      if (combined) lines = splitSetCookie(combined);
    }
    for (let i = 0; i < lines.length; i++) {
      const parsed = parseCookie(lines[i]);
      if (parsed) this.cookies[parsed.name] = parsed;
    }
  }

  header(): string {
    const names = Object.keys(this.cookies);
    const parts: string[] = [];
    for (let i = 0; i < names.length; i++) {
      const c = this.cookies[names[i]];
      parts.push(c.name + "=" + c.value);
    }
    return parts.join("; ");
  }

  /** Header string with cookie values stripped — safe to log. */
  names(): string {
    return Object.keys(this.cookies).sort().join(", ");
  }
}

export type InjectedCookie = {
  name: string;
  value: string;
  url: string;
  httpOnly: boolean;
  secure: boolean;
  sameSite: "Strict" | "Lax" | "None";
};

function cookieFlags(raw: string, origin: string): {
  httpOnly: boolean;
  secure: boolean;
  sameSite: "Strict" | "Lax" | "None";
} {
  let sameSite: "Strict" | "Lax" | "None" = "Lax";
  const match = /(?:^|;)\s*samesite\s*=\s*(strict|lax|none)/i.exec(raw);
  if (match) {
    const value = match[1].toLowerCase();
    if (value === "strict") sameSite = "Strict";
    else if (value === "none") sameSite = "None";
  }
  const originSecure = originOf(origin).indexOf("https:") === 0;
  return {
    httpOnly: /(?:^|;)\s*httponly\b/i.test(raw),
    secure: originSecure || /(?:^|;)\s*secure\b/i.test(raw),
    sameSite: sameSite,
  };
}

/** Playwright addCookies() payload. Strips bypass / preview-jwt secrets. */
export function playwrightCookiesFromJar(jar: CookieJar, origin: string): InjectedCookie[] {
  const base = String(origin || "").replace(/\/+$/, "");
  const names = Object.keys(jar.cookies);
  const rawCookies: InjectedCookie[] = [];
  for (let i = 0; i < names.length; i++) {
    const cookie = jar.cookies[names[i]];
    const flags = cookieFlags(cookie.raw, base);
    rawCookies.push({
      name: cookie.name,
      value: cookie.value,
      url: base + "/",
      httpOnly: flags.httpOnly,
      secure: flags.secure,
      sameSite: flags.sameSite,
    });
  }
  return stripSecretCookies(rawCookies);
}

async function parseJson(res: Response): Promise<Record<string, unknown>> {
  const text = await res.text();
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === "object") return parsed as Record<string, unknown>;
  } catch {
    /* not json */
  }
  return {};
}

export type ApiSession = {
  baseUrl: string;
  jar: CookieJar;
  user: E2eUserKey;
};

export async function apiLogin(user: E2eUserKey): Promise<ApiSession> {
  const creds = readCredentials(user);
  const baseUrl = readBaseUrl();
  if (!creds || !baseUrl) {
    throw new Error("api login skipped: missing E2E_BASE_URL or credentials for " + user);
  }
  const jar = new CookieJar();
  const csrfRes = await fetchSameOrigin(
    baseUrl + "/api/auth/csrf",
    baseUrl,
    { method: "GET" },
    0,
    jar
  );
  const csrfJson = await parseJson(csrfRes);
  const csrfToken = String(csrfJson.csrfToken || "");
  if (!csrfToken) {
    throw new Error("api login failed for " + user + ": no csrf token (" + csrfRes.status + ")");
  }

  const body = new URLSearchParams({
    csrfToken: csrfToken,
    username: creds.username,
    password: creds.password,
    callbackUrl: baseUrl,
    json: "true",
    redirect: "false",
  });
  const loginRes = await fetchSameOrigin(
    baseUrl + "/api/auth/callback/credentials",
    baseUrl,
    {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
      },
      body: body.toString(),
    },
    0,
    jar
  );

  const sessionRes = await fetchSameOrigin(
    baseUrl + "/api/auth/session",
    baseUrl,
    { method: "GET" },
    0,
    jar
  );
  const session = await parseJson(sessionRes);
  const sessionUser = session.user && typeof session.user === "object" ? (session.user as Record<string, unknown>) : null;
  if (!sessionUser || !sessionUser.userId) {
    throw new Error(
      assertSafeToLog(
        "api login failed for " + user + ": session empty (callback " + loginRes.status + ", cookies: " + jar.names() + ")"
      )
    );
  }
  return { baseUrl: baseUrl, jar: jar, user: user };
}

export async function apiGet(
  session: ApiSession,
  path: string,
  query?: Record<string, string>
): Promise<{ status: number; json: unknown; url: string }> {
  const url = new URL(session.baseUrl + path);
  if (query) {
    const keys = Object.keys(query);
    for (let i = 0; i < keys.length; i++) {
      if (query[keys[i]]) url.searchParams.set(keys[i], query[keys[i]]);
    }
  }
  const href = url.toString();
  const res = await fetchSameOrigin(
    href,
    session.baseUrl,
    {
      method: "GET",
      headers: {
        accept: "application/json",
      },
    },
    0,
    session.jar
  );
  let json: unknown = null;
  const text = await res.text();
  try {
    json = JSON.parse(text);
  } catch {
    json = { error: "non-json", length: text.length };
  }
  return { status: res.status, json: json, url: href };
}
