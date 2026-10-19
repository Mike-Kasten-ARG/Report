import type { BrowserContext, Route } from "@playwright/test";
import { isSameOrigin, originOf, vercelBypassHeaders } from "../env";

export type ApiCall = {
  url: string;
  method: string;
  status: number;
  startedDateTime: string;
};

export type WriteAttempt = {
  method: string;
  url: string;
};

export type ConsoleLine = {
  type: string;
  text: string;
};

const IGNORE_CONSOLE = [
  "Download the React DevTools",
  "Failed to load resource: the server responded with a status of 404",
];

function pathnameOf(url: string): string {
  try {
    return new URL(url, "http://local").pathname;
  } catch {
    const q = url.indexOf("?");
    return q >= 0 ? url.slice(0, q) : url;
  }
}

function isApiUrl(url: string): boolean {
  const path = pathnameOf(url);
  return path.indexOf("/api/") === 0 || path === "/api";
}

export function isAuthApiPath(url: string): boolean {
  const path = pathnameOf(url);
  return path === "/api/auth" || path.indexOf("/api/auth/") === 0;
}

function methodOf(method: string): string {
  return String(method || "").toUpperCase();
}

/**
 * Block every non-GET/HEAD request to the app origin except /api/auth/*
 * (Next server actions POST to page URLs, not only /api/*).
 */
export function isBlockedAppWrite(method: string, url: string, appOrigin: string): boolean {
  const m = methodOf(method);
  if (m === "GET" || m === "HEAD") return false;
  if (!appOrigin || !isSameOrigin(url, appOrigin)) return false;
  if (isAuthApiPath(url)) return false;
  return true;
}

/** Same as isBlockedAppWrite; infers origin from an absolute URL when omitted. */
export function isBlockedApiWrite(method: string, url: string, appOrigin?: string): boolean {
  const origin = appOrigin || originOf(url);
  if (origin) return isBlockedAppWrite(method, url, origin);
  return isBlockedAppWrite(method, "http://local" + (url.charAt(0) === "/" ? url : "/" + url), "http://local");
}

export function shouldIgnoreConsole(text: string): boolean {
  const value = String(text || "");
  for (let i = 0; i < IGNORE_CONSOLE.length; i++) {
    if (value.indexOf(IGNORE_CONSOLE[i]) >= 0) return true;
  }
  return false;
}

export function unexpectedApiStatuses(
  calls: ApiCall[],
  allow: number[]
): ApiCall[] {
  const allowed: Record<number, boolean> = { 0: false };
  for (let i = 0; i < allow.length; i++) allowed[allow[i]] = true;
  const bad: ApiCall[] = [];
  for (let i = 0; i < calls.length; i++) {
    if (!isApiUrl(calls[i].url)) continue;
    if (calls[i].status < 400) continue;
    if (allowed[calls[i].status]) continue;
    bad.push(calls[i]);
  }
  return bad;
}

export function isApiPath(url: string): boolean {
  return isApiUrl(url);
}

/**
 * Write-guard + origin-scoped Vercel bypass. The secret is attached only to
 * requests whose origin equals the app origin — never as a global header.
 */
export async function installWriteGuard(
  context: BrowserContext,
  attempts: WriteAttempt[],
  appOrigin: string
): Promise<void> {
  const origin = originOf(appOrigin) || appOrigin;
  const bypass = vercelBypassHeaders();
  const hasBypass = Object.keys(bypass).length > 0;
  await context.route("**/*", function (route: Route) {
    const req = route.request();
    const method = req.method();
    const url = req.url();
    if (isBlockedAppWrite(method, url, origin)) {
      attempts.push({ method: method, url: url });
      return route.abort("blockedbyclient");
    }
    if (hasBypass && isSameOrigin(url, origin)) {
      const headers = Object.assign({}, req.headers(), bypass);
      return route.continue({ headers: headers });
    }
    return route.continue();
  });
}

export function finalPathname(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return pathnameOf(url);
  }
}

/** /login, /no-access, /forbidden — FAIL unless the screen is classified blocked. */
export function isDeniedPath(pathname: string): boolean {
  const path = String(pathname || "");
  if (path === "/login" || path.indexOf("/login/") === 0) return true;
  if (path === "/no-access" || path === "/forbidden") return true;
  return false;
}

export function isLoginPath(pathname: string): boolean {
  const path = String(pathname || "");
  return path === "/login" || path.indexOf("/login/") === 0;
}

export function looksLikeGlLock(body: string, pathname: string, apiCalls: ApiCall[]): boolean {
  const path = String(pathname || "");
  if (isDeniedPath(path)) return true;
  if (GL_LOCK_RE.test(body || "")) return true;
  if (path.indexOf("/gl-dash") !== 0 && path !== "/gl-dash") return true;
  for (let i = 0; i < apiCalls.length; i++) {
    if (apiCalls[i].status === 403 && /\/api\/gl(\/|$)/.test(apiCalls[i].url)) return true;
  }
  return false;
}

export const RAW_ERROR_RE = /API Error|This card could not load/i;
export const NOTICE_HINT_RE = /Choose one company in the (sidebar )?tenant picker/i;
export const PICK_ONE_RE = /Pick one tenant/i;
export const TENANT_LABEL_RE = /\b(CPG|BF|SUP)\s·/;
export const EMPTY_RANKED_RE = /No rows for this filter/i;
export const GL_LOCK_RE = /Financial statements aren't available for your role|aren't available for your role/i;
