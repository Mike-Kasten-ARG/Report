import { NextRequest, NextResponse } from "next/server";
import {
  applySignOutCookiesToHeaders,
  SIGN_OUT_REDIRECT,
} from "../../lib/auth/signOutCookies";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Inactive / deleted session. RSC auth() cannot persist Set-Cookie, so the
 * leftover Auth.js JWT still looks logged-in on Edge. This handler expires
 * every session-token chunk and sets the signed-out marker, then 303s to /login.
 */
function expiredResponse(req: NextRequest) {
  const url = new URL(req.url);
  url.pathname = SIGN_OUT_REDIRECT;
  url.search = "";
  const host = req.headers.get("host");
  if (host) url.host = host;
  const res = NextResponse.redirect(url, 303);
  applySignOutCookiesToHeaders(res.headers, {
    host: host,
    setMarker: true,
    cookieHeader: req.headers.get("cookie"),
  });
  return res;
}

export function GET(req: NextRequest) {
  return expiredResponse(req);
}

export function POST(req: NextRequest) {
  return expiredResponse(req);
}
