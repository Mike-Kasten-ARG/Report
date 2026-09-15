import type { NextAuthConfig } from "next-auth";

function copyAuthFields(
  target: Record<string, unknown>,
  source: Record<string, unknown> | undefined
) {
  if (!source) return target;
  if (source.userId != null) target.userId = source.userId;
  if (source.username != null) target.username = source.username;
  if (source.isMaster != null) target.isMaster = source.isMaster;
  if ("tenantId" in source) target.tenantId = source.tenantId;
  if ("tenantCompanyTag" in source) target.tenantCompanyTag = source.tenantCompanyTag;
  if ("tenantName" in source) target.tenantName = source.tenantName;
  if (source.allowedTenantIds != null) target.allowedTenantIds = source.allowedTenantIds;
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
        session.user.tenantId = token.tenantId ? String(token.tenantId) : null;
        session.user.tenantCompanyTag = token.tenantCompanyTag ? String(token.tenantCompanyTag) : null;
        session.user.tenantName = token.tenantName ? String(token.tenantName) : null;
        const allowed = Array.isArray(token.allowedTenantIds) ? token.allowedTenantIds : [];
        const ids: string[] = [];
        for (let i = 0; i < allowed.length; i++) {
          const id = String(allowed[i] || "").trim();
          if (id) ids.push(id);
        }
        session.user.allowedTenantIds = ids;
      }
      return session;
    },
  },
} satisfies NextAuthConfig;
