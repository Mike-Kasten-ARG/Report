import type { NextAuthConfig } from "next-auth";
import { applyPreviewAuthUrl, rewriteAbsoluteAuthUrl } from "./app/lib/auth/authUrl";
import { sessionTenantOpts } from "./app/lib/auth/tenantFilter";
import { parseDemoFlag } from "./app/lib/demo/persist";

applyPreviewAuthUrl();

function copyAuthFields(
  target: Record<string, unknown>,
  source: Record<string, unknown> | undefined
) {
  if (!source) return target;
  if (source.userId != null) target.userId = source.userId;
  if (source.username != null) target.username = source.username;
  if (source.isMaster != null) target.isMaster = source.isMaster;
  if (source.forceDemo != null) target.forceDemo = !!source.forceDemo;
  if ("demoMode" in source) target.demoMode = parseDemoFlag(source.demoMode);
  if (source.allowedTabs != null) target.allowedTabs = source.allowedTabs;
  if (source.allowedProducts != null) target.allowedProducts = source.allowedProducts;
  if (source.productsByTenant != null) target.productsByTenant = source.productsByTenant;
  if (source.tabsByTenant != null) target.tabsByTenant = source.tabsByTenant;
  if (source.productsAt != null) target.productsAt = source.productsAt;
  if (source.userType != null) target.userType = source.userType;
  if (source.slsmanCodes != null) target.slsmanCodes = source.slsmanCodes;
  if (source.hasGlAccess != null) target.hasGlAccess = !!source.hasGlAccess;
  return target;
}

export const authConfig = {
  trustHost: true,
  pages: { signIn: "/login" },
  // Auth.js default session cookie is SameSite=Lax. Do not set
  // cookies.sessionToken.options.sameSite to "none": PATCH /api/me/email
  // allows a request with no Origin/Referer only because a cross-site
  // browser cannot send that cookie.
  session: { strategy: "jwt" },
  providers: [],
  callbacks: {
    jwt({ token, user, trigger }) {
      if (trigger === "update") return token;
      copyAuthFields(token as Record<string, unknown>, user as unknown as Record<string, unknown> | undefined);
      return token;
    },
    redirect({ url, baseUrl }) {
      const dest = rewriteAbsoluteAuthUrl(url) || rewriteAbsoluteAuthUrl(baseUrl) || baseUrl;
      return dest;
    },
    session({ session, token }) {
      if (session.user) {
        session.user.userId = String(token.userId || "");
        session.user.username = String(token.username || "");
        session.user.isMaster = !!token.isMaster;
        session.user.forceDemo = !!token.forceDemo;
        session.user.demoMode = !!token.forceDemo || (!!token.isMaster && parseDemoFlag(token.demoMode));
        session.user.tenantId = token.tenantId ? String(token.tenantId) : null;
        session.user.tenantSelection = token.tenantSelection ? String(token.tenantSelection) : null;
        session.user.tenantCompanyTag = token.tenantCompanyTag ? String(token.tenantCompanyTag) : null;
        session.user.tenantName = token.tenantName ? String(token.tenantName) : null;
        const allowed = Array.isArray(token.allowedTenantIds) ? token.allowedTenantIds : [];
        const ids: string[] = [];
        for (let i = 0; i < allowed.length; i++) {
          const id = String(allowed[i] || "").trim();
          if (id) ids.push(id);
        }
        session.user.allowedTenantIds = ids;
        if (Array.isArray(token.allowedTabs)) {
          const tabIds: string[] = [];
          for (let i = 0; i < token.allowedTabs.length; i++) {
            const id = String(token.allowedTabs[i] || "").trim();
            if (id) tabIds.push(id);
          }
          session.user.allowedTabs = tabIds;
        }
        if (Array.isArray(token.allowedProducts)) {
          const productIds: string[] = [];
          for (let i = 0; i < token.allowedProducts.length; i++) {
            const id = String(token.allowedProducts[i] || "").trim();
            if (id) productIds.push(id);
          }
          session.user.allowedProducts = productIds;
        }
        if (token.productsByTenant && typeof token.productsByTenant === "object" && !Array.isArray(token.productsByTenant)) {
          session.user.productsByTenant = token.productsByTenant as Record<string, string[]>;
        }
        if (token.tabsByTenant && typeof token.tabsByTenant === "object" && !Array.isArray(token.tabsByTenant)) {
          session.user.tabsByTenant = token.tabsByTenant as Record<string, string[] | null>;
        }
        if (typeof token.productsAt === "number") session.user.productsAt = token.productsAt;
        session.user.tenants = sessionTenantOpts(token.tenants);
        session.user.userType = token.userType ? String(token.userType) : "tenant_admin";
        const slsmanCodes: string[] = [];
        if (Array.isArray(token.slsmanCodes)) {
          for (let i = 0; i < token.slsmanCodes.length; i++) {
            const code = String(token.slsmanCodes[i] || "").trim();
            if (code) slsmanCodes.push(code);
          }
        }
        session.user.slsmanCodes = slsmanCodes;
        session.user.hasGlAccess = token.hasGlAccess !== false;
      }
      return session;
    },
  },
} satisfies NextAuthConfig;
