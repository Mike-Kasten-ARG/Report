/**
 * Cookie login for the API sum harness. Uses Auth.js credentials callback.
 * Never logs username/password values.
 */

import { LIVE_FETCH_TIMEOUT_MS } from "../api/retry";
import {
  assertSafeToLog,
  readBaseUrl,
  readCredentials,
  vercelBypassHeaders,
  type E2eUserKey,
} from "../env";

function requestHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = Object.assign({}, vercelBypassHeaders(), extra || {});
  return headers;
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

  absorb(res: Response): void {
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
  const csrfRes = await fetch(baseUrl + "/api/auth/csrf", {
    headers: requestHeaders({ cookie: jar.header() }),
    redirect: "manual",
    signal: AbortSignal.timeout(LIVE_FETCH_TIMEOUT_MS),
  });
  jar.absorb(csrfRes);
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
  const loginRes = await fetch(baseUrl + "/api/auth/callback/credentials", {
    method: "POST",
    headers: requestHeaders({
      "content-type": "application/x-www-form-urlencoded",
      cookie: jar.header(),
    }),
    body: body.toString(),
    redirect: "manual",
    signal: AbortSignal.timeout(LIVE_FETCH_TIMEOUT_MS),
  });
  jar.absorb(loginRes);

  let loc = loginRes.headers.get("location") || "";
  let hops = 0;
  let current = loginRes;
  while (loc && hops < 6 && current.status >= 300 && current.status < 400) {
    hops += 1;
    const nextUrl = loc.startsWith("http") ? loc : baseUrl + loc;
    current = await fetch(nextUrl, {
      headers: requestHeaders({ cookie: jar.header() }),
      redirect: "manual",
      signal: AbortSignal.timeout(LIVE_FETCH_TIMEOUT_MS),
    });
    jar.absorb(current);
    loc = current.headers.get("location") || "";
  }

  const sessionRes = await fetch(baseUrl + "/api/auth/session", {
    headers: requestHeaders({ cookie: jar.header() }),
    signal: AbortSignal.timeout(LIVE_FETCH_TIMEOUT_MS),
  });
  jar.absorb(sessionRes);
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
  const res = await fetch(url.toString(), {
    headers: requestHeaders({
      cookie: session.jar.header(),
      accept: "application/json",
    }),
    signal: AbortSignal.timeout(LIVE_FETCH_TIMEOUT_MS),
  });
  session.jar.absorb(res);
  let json: unknown = null;
  const text = await res.text();
  try {
    json = JSON.parse(text);
  } catch {
    json = { error: "non-json", length: text.length };
  }
  return { status: res.status, json: json, url: url.toString() };
}
