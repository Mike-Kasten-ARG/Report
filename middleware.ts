import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "./auth.config";
import {
  canAccessAnyTab,
  canAccessTab,
  firstAllowedHref,
  tabIdForPagePath,
  tabIdsForApiPath,
} from "./app/lib/nav/tabs";
import { isMasterOnlyAppPath } from "./app/lib/products";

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

function tabAccess(user: { isMaster?: boolean; allowedTabs?: string[] | null } | undefined) {
  return {
    isMaster: !!(user && user.isMaster),
    allowedTabs: user && Array.isArray(user.allowedTabs) ? user.allowedTabs : null,
  };
}

export default auth((req) => {
  const path = req.nextUrl.pathname;

  if (PUBLIC_BRAND_ASSETS.has(path)) {
    return;
  }

  const user = req.auth && req.auth.user;
  const loggedIn = !!(user && (user.userId || user.username));
  const tenantId = user && user.tenantId ? String(user.tenantId) : "";
  const isMaster = !!(user && user.isMaster);

  if (path.startsWith("/login/select-tenant")) {
    if (!loggedIn) {
      return redirectTo(req, "/login");
    }
    return;
  }

  if (path.startsWith("/login")) {
    if (loggedIn && tenantId) {
      return redirectTo(req, "/");
    }
    if (loggedIn && !tenantId) {
      return redirectTo(req, "/login/select-tenant");
    }
    return;
  }

  if (!loggedIn) {
    if (path.startsWith("/api/")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return redirectTo(req, "/login", "?callbackUrl=" + encodeURIComponent(path));
  }

  const masterOnlyPath =
    path.startsWith("/master-settings") ||
    path.startsWith("/api/master-settings") ||
    path.startsWith("/admin") ||
    path.startsWith("/api/admin") ||
    isMasterOnlyAppPath(path);

  if (masterOnlyPath) {
    if (!isMaster) {
      if (path.startsWith("/api/")) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      return redirectTo(req, "/");
    }
    return;
  }

  if (!tenantId) {
    if (path.startsWith("/api/")) {
      return NextResponse.json({ error: "Select a tenant" }, { status: 403 });
    }
    return redirectTo(req, "/login/select-tenant");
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
});

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|ask-mike-bi-logo.png|ask-mike-bi-icon.png|mcubed-bi-logo.png|robots.txt|sitemap.xml|api/auth|api/cron).*)",
  ],
};
