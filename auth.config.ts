import type { NextAuthConfig } from "next-auth";
import { sessionTenantOpts } from "./app/lib/auth/tenantFilter";
import { parseDemoFlag } from "./app/lib/demo/persist";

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
  if ("tenantId" in source) target.tenantId = source.tenantId;
  if ("tenantSelection" in source) target.tenantSelection = source.tenantSelection;
  if ("tenantCompanyTag" in source) target.tenantCompanyTag = source.tenantCompanyTag;
  if ("tenantName" in source) target.tenantName = source.tenantName;
  if (source.allowedTenantIds != null) target.allowedTenantIds = source.allowedTenantIds;
  if (source.allowedTabs != null) target.allowedTabs = source.allowedTabs;
  if (source.allowedProducts != null) target.allowedProducts = source.allowedProducts;
  if (source.userType != null) target.userType = source.userType;
  if (source.slsmanCodes != null) target.slsmanCodes = source.slsmanCodes;
  if (Array.isArray(source.tenants)) target.tenants = sessionTenantOpts(source.tenants);
  return target;
}

export const authConfig = {
  trustHost: true,
  pages: { signIn: "/login" },
  session: { strategy: "jwt" },
  providers: [],
  callbacks: {
    jwt({ token, user }) {
      copyAuthFields(token as Record<string, unknown>, user as unknown as Record<string, unknown> | undefined);
      return token;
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
      }
      return session;
    },
  },
} satisfies NextAuthConfig;
