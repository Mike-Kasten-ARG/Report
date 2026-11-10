/**
 * CSRF same-origin check for PATCH /api/me/email.
 * Compare Origin (or Referer) host to the request Host.
 * Missing Origin and Referer is allowed (non-browser / tests).
 * A present cross-origin Origin or Referer fails closed.
 */

function requestHost(request: Request): string {
  const header = String(request.headers.get("host") || "").trim().toLowerCase();
  if (header) return header;
  try {
    return new URL(request.url).host.toLowerCase();
  } catch {
    return "";
  }
}

function hostFromUrl(value: string): string {
  const raw = String(value || "").trim();
  if (!raw) return "";
  try {
    return new URL(raw).host.toLowerCase();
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
