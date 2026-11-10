/**
 * CSRF same-origin check for PATCH /api/me/email.
 *
 * Compare Origin (or Referer) to the trusted Host header. Host is what the
 * platform sets (Vercel). We do not read x-forwarded-host: that header is not
 * guaranteed to be platform-set and a client can spoof it on some proxies.
 * Default ports :443 / :80 are stripped; comparison is lowercase.
 *
 * Missing Origin and Referer is allowed for non-browser clients. That relies
 * on the session cookie being SameSite=Lax (the Auth.js default; this repo
 * does not override cookies.sessionToken.sameSite to "none"). A cross-site
 * browser request cannot send that cookie, so a missing Origin is not a CSRF
 * hole for cookie-authenticated PATCH. A present cross-origin Origin or
 * Referer fails closed.
 */

function stripDefaultPort(host: string): string {
  const raw = String(host || "").trim().toLowerCase();
  if (raw.length > 4 && raw.slice(-4) === ":443") return raw.slice(0, -4);
  if (raw.length > 3 && raw.slice(-3) === ":80") return raw.slice(0, -3);
  return raw;
}

function requestHost(request: Request): string {
  const header = String(request.headers.get("host") || "").trim();
  if (header) return stripDefaultPort(header);
  try {
    return stripDefaultPort(new URL(request.url).host);
  } catch {
    return "";
  }
}

function hostFromUrl(value: string): string {
  const raw = String(value || "").trim();
  if (!raw) return "";
  try {
    return stripDefaultPort(new URL(raw).host);
  } catch {
    return "";
  }
}

export function selfEmailOriginAllowed(request: Request): boolean {
  const host = requestHost(request);
  if (!host) return false;

  const origin = String(request.headers.get("origin") || "").trim();
  if (origin) {
    const originHost = hostFromUrl(origin);
    return !!originHost && originHost === host;
  }

  const referer = String(request.headers.get("referer") || request.headers.get("referrer") || "").trim();
  if (referer) {
    const refererHost = hostFromUrl(referer);
    return !!refererHost && refererHost === host;
  }

  return true;
}
