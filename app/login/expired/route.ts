import { NextRequest, NextResponse } from "next/server";
import {
  applySignOutCookiesToHeaders,
  requestSessionTokenCookieNames,
  SIGN_OUT_REDIRECT,
} from "../../lib/auth/signOutCookies";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Inactive / deleted session. RSC auth() cannot persist Set-Cookie, so the
 * leftover Auth.js JWT still looks logged-in on Edge. When a session-token
 * cookie is present, expire every chunk, set the signed-out marker, and 303
 * to /login. No token → 303 only, so a cross-site GET cannot force a logout.
 * Redirect host comes from request.url, not the Host header.
 */
function expiredResponse(req: NextRequest) {
  const url = new URL(req.url);
  url.pathname = SIGN_OUT_REDIRECT;
  url.search = "";
  const res = NextResponse.redirect(url, 303);
  const cookieHeader = req.headers.get("cookie");
  if (requestSessionTokenCookieNames(cookieHeader).length) {
    applySignOutCookiesToHeaders(res.headers, {
      host: req.headers.get("host"),
      setMarker: true,
      cookieHeader: cookieHeader,
    });
  }
  return res;
}

export function GET(req: NextRequest) {
  return expiredResponse(req);
}

export function POST(req: NextRequest) {
  return expiredResponse(req);
}
