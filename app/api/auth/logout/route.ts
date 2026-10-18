import { NextRequest, NextResponse } from "next/server";
import {
  applySignOutCookiesToHeaders,
  safeSignOutRedirect,
  SIGN_OUT_REDIRECT,
} from "../../../lib/auth/signOutCookies";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function logoutResponse(req: NextRequest) {
  const next = safeSignOutRedirect(req.nextUrl.searchParams.get("callbackUrl") || SIGN_OUT_REDIRECT);
  const url = new URL(req.url);
  url.pathname = next.split("?")[0] || SIGN_OUT_REDIRECT;
  url.search = next.indexOf("?") >= 0 ? next.slice(next.indexOf("?")) : "";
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
  return logoutResponse(req);
}

export function POST(req: NextRequest) {
  return logoutResponse(req);
}