import { NextRequest, NextResponse } from "next/server";
import { handlers } from "../../../../auth";
import {
  applySignOutCookiesToHeaders,
  shouldReturnEmptyAuthSession,
} from "../../../lib/auth/signOutCookies";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  if (
    shouldReturnEmptyAuthSession({
      path: req.nextUrl.pathname,
      method: req.method,
      cookieHeader: req.headers.get("cookie"),
    })
  ) {
    const res = NextResponse.json({});
    applySignOutCookiesToHeaders(res.headers, {
      host: req.headers.get("host"),
      setMarker: false,
      cookieHeader: req.headers.get("cookie"),
    });
    return res;
  }
  return handlers.GET(req);
}

export const POST = handlers.POST;
