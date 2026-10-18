import { NextRequest, NextResponse } from "next/server";
import { handlers } from "../../../../auth";
import {
  applySignOutCookiesToHeaders,
  authSessionShouldReturnEmpty,
  hasSignedOutMarkerFromCookieHeader,
  isAuthjsSignInPath,
  SIGN_OUT_REDIRECT,
} from "../../../lib/auth/signOutCookies";

export const runtime = "nodejs";

function signedOut(req: Request) {
  return hasSignedOutMarkerFromCookieHeader(req.headers.get("cookie"));
}

export async function GET(req: NextRequest) {
  const path = req.nextUrl.pathname;
  if (signedOut(req) && authSessionShouldReturnEmpty({ signedOut: true, pathname: path })) {
    const res = NextResponse.json({});
    applySignOutCookiesToHeaders(res.headers, { host: req.headers.get("host"), setMarker: true });
    return res;
  }
  return handlers.GET(req);
}

export async function POST(req: NextRequest) {
  const path = req.nextUrl.pathname;
  if (signedOut(req) && !isAuthjsSignInPath(path) && authSessionShouldReturnEmpty({ signedOut: true, pathname: path })) {
    const url = new URL(req.url);
    url.pathname = SIGN_OUT_REDIRECT;
    url.search = "";
    const host = req.headers.get("host");
    if (host) url.host = host;
    const res = NextResponse.redirect(url, 303);
    applySignOutCookiesToHeaders(res.headers, { host: host, setMarker: true });
    return res;
  }
  return handlers.POST(req);
}