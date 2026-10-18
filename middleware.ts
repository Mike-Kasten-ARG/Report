import NextAuth from "next-auth";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { authConfig } from "./auth.config";
import {
  canAccessAnyTab,
  canAccessTab,
  firstAllowedHref,
  tabIdForPagePath,
  tabIdsForApiPath,
} from "./app/lib/nav/tabs";
import { canAccessProduct } from "./app/lib/auth/productAccess";
import {
  applySignOutCookiesToHeaders,
  hasSignedOutMarker,
  loginGateRedirect,
  SIGNED_OUT_COOKIE,
} from "./app/lib/auth/signOutCookies";
import { firstAllowedProductHref, gatedProductIdForPath } from "./app/lib/products";
import { isPublicLegalPath } from "./app/lib/legal/publicPaths";

const { auth } = NextAuth(authConfig);

/** Public chrome files that must never be redirected to /login HTML. */
const PUBLIC_BRAND_ASSETS = new Set([
  "/favicon.ico",
  "/icon",
  "/icon.png",
  "/apple-icon",
  "/apple-icon.png",
  "/ask-mike-bi-logo.png",
  "/ask-mike-bi-icon.png",
  "/mcubed-bi-logo.png",
  "/brand/full.svg",
  "/brand/sidebar.svg",
  "/brand/favicon.svg",
  "/brand/mono.svg",
  "/robots.txt",
  "/sitemap.xml",
]);

function redirectTo(req: { nextUrl: URL; headers: Headers; url: string }, pathname: string, search?: string) {
  const url = new URL(req.url);
  url.pathname = pathname;
  url.search = search || "";
  const host = req.headers.get("host");
  if (host) url.host = host;
  return NextResponse.redirect(url);
}

function signedOutResponse(req: NextRequest) {
  const path = req.nextUrl.pathname;
  const host = req.headers.get("host");
  function withClears(res: NextResponse) {
    applySignOutCookiesToHeaders(res.headers, { host: host, setMarker: true });
    return res;
  }
  if (PUBLIC_BRAND_ASSETS.has(path) || path.startsWith("/brand/") || isPublicLegalPath(path)) {
    return withClears(NextResponse.next());
  }
  if (path.startsWith("/login/select-tenant") || path.startsWith("/login/continue")) {
    return withClears(redirectTo(req, "/login"));
  }
  if (path.startsWith("/login")) {
    return withClears(NextResponse.next());
  }
  if (path.startsWith("/api/")) {
    return withClears(NextResponse.json({ error: "Unauthorized" }, { status: 401 }));
  }
  return withClears(redirectTo(req, "/login"));
}

function tabAccess(user: { isMaster?: boolean; allowedTabs?: string[] | null } | undefined) {
  return {
    isMaster: !!(user && user.isMaster),
    allowedTabs: user && Array.isArray(user.allowedTabs) ? user.allowedTabs : null,
  };
}

function productAccess(user: {
  isMaster?: boolean;
  forceDemo?: boolean;
  username?: string;
  allowedProducts?: string[] | null;
} | undefined) {
  return {
    isMaster: !!(user && user.isMaster),
    forceDemo: !!(user && user.forceDemo),
    username: user && user.username,
    allowedProducts: user && Array.isArray(user.allowedProducts) ? user.allowedProducts : null,
  };
}

type AppMiddleware = (
  req: NextRequest,
  event: NextFetchEvent
) => ReturnType<typeof signedOutResponse> | void | Promise<unknown>;

const authMiddleware = auth((req) => {
  const path = req.nextUrl.pathname;

  if (PUBLIC_BRAND_ASSETS.has(path) || path.startsWith("/brand/") || isPublicLegalPath(path)) {
    return;
  }

  const user = req.auth && req.auth.user;
  const loggedIn = !!(user && (user.userId || user.username));
  const tenantId = user && user.tenantId ? String(user.tenantId) : "";
  const isMaster = !!(user && user.isMaster);

  if (path.startsWith("/login/select-tenant") || path.startsWith("/login/continue")) {
    const gate = loginGateRedirect({ path: path, loggedIn: loggedIn, tenantId: tenantId, signedOut: false });
    if (gate) return redirectTo(req, gate);
    return;
  }

  if (path.startsWith("/login")) {
    const gate = loginGateRedirect({ path: path, loggedIn: loggedIn, tenantId: tenantId, signedOut: false });
    if (gate) return redirectTo(req, gate);
    return;
  }

  if (!loggedIn) {
    if (path.startsWith("/api/")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return redirectTo(req, "/login", "?callbackUrl=" + encodeURIComponent(path));
  }

  // Clear Master-only deny page. Must stay outside /admin so the redirect does not loop.
  if (path === "/forbidden") {
    return;
  }

  const masterAdminPath =
    path.startsWith("/master-settings") ||
    path.startsWith("/api/master-settings") ||
    path.startsWith("/admin") ||
    path.startsWith("/api/admin");

  if (masterAdminPath) {
    if (!isMaster) {
      if (path.startsWith("/api/")) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      if (path.startsWith("/admin")) {
        return redirectTo(req, "/forbidden");
      }
      return redirectTo(req, "/");
    }
    return;
  }

  const products = productAccess(user);
  const productId = gatedProductIdForPath(path);

  // Master keeps CRM/Collections without an active tenant (legacy master-only gate).
  if (isMaster && (productId === "crm" || productId === "collections")) {
    return;
  }

  if (!tenantId) {
    if (path.startsWith("/api/")) {
      return NextResponse.json({ error: "Select a tenant" }, { status: 403 });
    }
    return redirectTo(req, "/login/select-tenant");
  }

  if (productId && !canAccessProduct(products, productId)) {
    if (path.startsWith("/api/")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const next = firstAllowedProductHref(products);
    if (next === path) return redirectTo(req, "/no-access");
    return redirectTo(req, next);
  }

  const access = tabAccess(user);

  if (path.startsWith("/api/")) {
    const tabIds = tabIdsForApiPath(path, req.nextUrl.searchParams);
    if (tabIds && !canAccessAnyTab(access, tabIds)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    return;
  }

  const tabId = tabIdForPagePath(path);
  if (tabId && !canAccessTab(access, tabId)) {
    const next = firstAllowedHref(access);
    if (next === path) return redirectTo(req, "/no-access");
    return redirectTo(req, next);
  }
}) as AppMiddleware;

export default function middleware(req: NextRequest, event: NextFetchEvent) {
  if (hasSignedOutMarker(req.cookies.get(SIGNED_OUT_COOKIE)?.value)) {
    return signedOutResponse(req);
  }
  return authMiddleware(req, event);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|ask-mike-bi-logo.png|ask-mike-bi-icon.png|mcubed-bi-logo.png|brand/|robots.txt|sitemap.xml|api/auth|api/cron).*)",
  ],
};
