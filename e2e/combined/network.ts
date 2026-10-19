import type { BrowserContext, Route } from "@playwright/test";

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

/** Non-GET /api/* except /api/auth/* must be blocked in every browser context. */
export function isBlockedApiWrite(method: string, url: string): boolean {
  if (!isApiUrl(url)) return false;
  if (isAuthApiPath(url)) return false;
  return String(method || "").toUpperCase() !== "GET";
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

export async function installWriteGuard(
  context: BrowserContext,
  attempts: WriteAttempt[]
): Promise<void> {
  await context.route("**/api/**", function (route: Route) {
    const req = route.request();
    const method = req.method();
    const url = req.url();
    if (isBlockedApiWrite(method, url)) {
      attempts.push({ method: method, url: url });
      return route.abort("blockedbyclient");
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

export const RAW_ERROR_RE = /API Error|This card could not load/i;
export const NOTICE_HINT_RE = /Choose one company in the (sidebar )?tenant picker/i;
export const PICK_ONE_RE = /Pick one tenant/i;
export const TENANT_LABEL_RE = /\b(CPG|BF|SUP)\s·/;
export const EMPTY_RANKED_RE = /No rows for this filter/i;
