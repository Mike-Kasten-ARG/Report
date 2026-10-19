import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { applyPreviewAuthUrl } from "./app/lib/auth/authUrl";
import { authConfig } from "./auth.config";

applyPreviewAuthUrl();
import {
  authenticateUser,
  listMembershipTenants,
  pickableTenantsForUser,
  userCanActivateTenant,
  type MembershipTenant,
  type TenantRow,
} from "./app/lib/auth/users";
import { sessionTenantOpts } from "./app/lib/auth/tenantFilter";
import { DEMO_COOKIE, DEMO_COOKIE_MAX_AGE, parseDemoFlag } from "./app/lib/demo/persist";
import { isForcedDemoUser } from "./app/lib/demo/forceFlag";
import { demoCookieStoreValue, resolveSessionDemoMode } from "./app/lib/demo/sessionFlag";
import { effectiveAllowedTabs } from "./app/lib/nav/tabs";
import { masterProductIds } from "./app/lib/auth/productAccess";
import { loadAllowedProductIds } from "./app/lib/auth/productAccessStore";
import { loadUserSalesmanScopes, resolveSessionSalesmanScope } from "./app/lib/auth/userSalesmanScope";
import { hasGlAccessFromMemberships } from "./app/lib/glAccess";
import { applyCrmUserAccessToProducts } from "./app/lib/auth/crmUserAccess";
import { loadCrmUserAccessEnabled } from "./app/lib/auth/crmUserAccessStore";
import { expireSignedOutMarkerInStore, jwtMayWriteDemoCookie } from "./app/lib/auth/signOutCookies";
import { sanitizeJwtTenantSelection } from "./app/lib/auth/tenantSelection";
import { ALL_TENANTS_SELECTION } from "./app/lib/tenantScopeConstants";
import { cookies } from "next/headers";

function membershipRoleForTenant(memberships: MembershipTenant[], tenantId: string | null) {
  const id = String(tenantId || "").trim();
  if (!id) return null;
  for (let i = 0; i < memberships.length; i++) {
    if (memberships[i].tenantId === id) return memberships[i].role;
  }
  return null;
}

async function salesmanScopeForSession(opts: {
  userId: string;
  username: string;
  isMaster: boolean;
  forceDemo: boolean;
  tenantId: string | null;
  memberships: MembershipTenant[];
}) {
  return resolveSessionSalesmanScope({
    userId: opts.userId,
    tenantId: opts.tenantId,
    isMaster: opts.isMaster,
    forceDemo: opts.forceDemo,
    username: opts.username,
    membershipRole: membershipRoleForTenant(opts.memberships, opts.tenantId),
  });
}

async function glAccessForSession(opts: {
  userId: string;
  isMaster: boolean;
  forceDemo: boolean;
  memberships: MembershipTenant[];
}) {
  if (opts.isMaster || opts.forceDemo) return true;
  const tenants: { id: string; tag: string }[] = [];
  for (let i = 0; i < opts.memberships.length; i++) {
    tenants.push({
      id: opts.memberships[i].tenantId,
      tag: opts.memberships[i].tenantCompanyTag,
    });
  }
  const rows = await loadUserSalesmanScopes(opts.userId);
  return hasGlAccessFromMemberships(tenants, rows, {
    isMaster: opts.isMaster,
    forceDemo: opts.forceDemo,
  });
}

function demoModeFromCookie() {
  try {
    return parseDemoFlag(cookies().get(DEMO_COOKIE)?.value);
  } catch {
    return false;
  }
}

function readDemoCookieRaw(): string | undefined {
  try {
    const raw = cookies().get(DEMO_COOKIE)?.value;
    return raw == null ? undefined : String(raw);
  } catch {
    return undefined;
  }
}

function writeDemoCookie(enabled: boolean) {
  try {
    cookies().set(DEMO_COOKIE, demoCookieStoreValue(enabled), {
      path: "/",
      maxAge: DEMO_COOKIE_MAX_AGE,
      sameSite: "lax",
    });
  } catch {
    /* GET / pages cannot always mutate cookies */
  }
}

function jwtTenantsFromRows(rows: { id: string; name?: string | null; company_tag?: string | null }[]) {
  const raw: { id: string; name: string | null; companyTag: string | null }[] = [];
  for (let i = 0; i < rows.length; i++) {
    raw.push({
      id: rows[i].id,
      name: rows[i].name || null,
      companyTag: rows[i].company_tag || null,
    });
  }
  return sessionTenantOpts(raw);
}

function membershipRows(memberships: MembershipTenant[]): TenantRow[] {
  const out: TenantRow[] = [];
  for (let i = 0; i < memberships.length; i++) {
    out.push({
      id: memberships[i].tenantId,
      name: memberships[i].tenantName,
      slug: null,
      company_tag: memberships[i].tenantCompanyTag,
      active: true,
    });
  }
  return out;
}

function allowedIdsFromMemberships(memberships: { tenantId: string }[]) {
  const ids: string[] = [];
  for (let i = 0; i < memberships.length; i++) ids.push(memberships[i].tenantId);
  return ids;
}

async function productsForActiveTenant(opts: {
  isMaster: boolean;
  forceDemo?: boolean;
  tenantId: string | null;
  userId?: string | null;
  username?: string | null;
}) {
  if (opts.isMaster || opts.forceDemo) return masterProductIds();
  const ids = await loadAllowedProductIds(opts.tenantId);
  const userId = String(opts.userId || "").trim();
  const tenantId = String(opts.tenantId || "").trim();
  if (!userId || !tenantId) return ids;
  const enabled = await loadCrmUserAccessEnabled(userId, tenantId);
  return applyCrmUserAccessToProducts(ids, {
    isMaster: opts.isMaster,
    forceDemo: opts.forceDemo,
    username: opts.username,
    crmUserEnabled: enabled,
  });
}

function tabsForActiveTenant(opts: {
  isMaster: boolean;
  tenantId: string | null;
  memberships: MembershipTenant[];
}) {
  if (opts.isMaster) return effectiveAllowedTabs({ isMaster: true, stored: null });
  const tenantId = String(opts.tenantId || "").trim();
  if (tenantId) {
    for (let i = 0; i < opts.memberships.length; i++) {
      if (opts.memberships[i].tenantId === tenantId) {
        return effectiveAllowedTabs({ isMaster: false, stored: opts.memberships[i].allowedTabs });
      }
    }
  }
  return effectiveAllowedTabs({ isMaster: false, stored: null });
}

function credValue(credentials: unknown, key: string) {
  if (!credentials || typeof credentials !== "object") return "";
  const raw = (credentials as Record<string, unknown>)[key];
  const v = Array.isArray(raw) ? raw[0] : raw;
  return String(v == null ? "" : v).trim();
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      credentials: {
        username: { label: "Username", type: "text" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        try {
          const username = credValue(credentials, "username");
          const password = credValue(credentials, "password");
          if (!username || !password) return null;
          const result = await authenticateUser(username, password);
          if (!result.user) return null;
          const user = result.user;
          const memberships = await listMembershipTenants(user.id);
          if (!user.is_master && memberships.length === 0) {
            throw new Error("NO_MEMBERSHIPS");
          }
          let tenantId: string | null = null;
          let tenantCompanyTag: string | null = null;
          let tenantName: string | null = null;
          let tenantSelection: string | null = null;
          if (!user.is_master && memberships.length === 1) {
            tenantId = memberships[0].tenantId;
            tenantCompanyTag = memberships[0].tenantCompanyTag;
            tenantName = memberships[0].tenantName;
            tenantSelection = tenantId;
          } else if (!user.is_master && memberships.length > 1) {
            tenantId = memberships[0].tenantId;
            tenantCompanyTag = memberships[0].tenantCompanyTag;
            tenantName = memberships[0].tenantName;
            tenantSelection = ALL_TENANTS_SELECTION;
          }
          const forceDemo = isForcedDemoUser({ forceDemo: user.force_demo, username: user.username });
          const pickable = user.is_master
            ? await pickableTenantsForUser({ userId: user.id, isMaster: true })
            : membershipRows(memberships);
          const salesmanScope = await salesmanScopeForSession({
            userId: user.id,
            username: user.username,
            isMaster: user.is_master,
            forceDemo: forceDemo,
            tenantId: tenantId,
            memberships: memberships,
          });
          const hasGlAccess = await glAccessForSession({
            userId: user.id,
            isMaster: user.is_master,
            forceDemo: forceDemo,
            memberships: memberships,
          });
          return {
            id: user.id,
            name: user.username,
            userId: user.id,
            username: user.username,
            isMaster: user.is_master,
            forceDemo: forceDemo,
            demoMode: forceDemo || (!!user.is_master && demoModeFromCookie()),
            tenantId: tenantId,
            tenantSelection: tenantSelection,
            tenantCompanyTag: tenantCompanyTag,
            tenantName: tenantName,
            allowedTenantIds: allowedIdsFromMemberships(memberships),
            allowedTabs: tabsForActiveTenant({
              isMaster: user.is_master,
              tenantId: tenantId,
              memberships: memberships,
            }),
            allowedProducts: await productsForActiveTenant({
              isMaster: user.is_master,
              forceDemo: forceDemo,
              tenantId: tenantId,
              userId: user.id,
              username: user.username,
            }),
            userType: salesmanScope.userType,
            slsmanCodes: salesmanScope.slsmanCodes,
            hasGlAccess: hasGlAccess,
            tenants: jwtTenantsFromRows(pickable),
          };
        } catch (err: unknown) {
          const msg = err && typeof err === "object" && "message" in err ? String((err as { message?: string }).message) : "";
          if (
            msg.indexOf("NO_MEMBERSHIPS") >= 0 ||
            msg.indexOf("AUTH_MAP") >= 0 ||
            msg.indexOf("AUTH_DB") >= 0 ||
            msg.indexOf("AUTH_SALESMAN_SCOPE") >= 0
          ) {
            throw err;
          }
          const lower = msg.toLowerCase();
          if (lower.indexOf("permission denied") >= 0 || lower.indexOf("does not exist") >= 0) {
            throw new Error("AUTH_DB");
          }
          console.error("[auth] authorize failed", msg);
          return null;
        }
      },
    }),
  ],
  callbacks: {
    ...authConfig.callbacks,
    async jwt({ token, user, trigger, session }) {
      if (user) {
        try {
          expireSignedOutMarkerInStore(cookies());
        } catch {
          /* GET / pages cannot always mutate cookies */
        }
        token.userId = user.userId;
        token.username = user.username;
        token.isMaster = user.isMaster;
        token.forceDemo = !!user.forceDemo;
        token.demoMode = !!user.forceDemo || (!!user.isMaster && parseDemoFlag(user.demoMode));
        token.tenantId = user.tenantId;
        token.tenantSelection = user.tenantSelection || (user.tenantId ? String(user.tenantId) : null);
        token.tenantCompanyTag = user.tenantCompanyTag;
        token.tenantName = user.tenantName;
        token.allowedTenantIds = user.allowedTenantIds || [];
        token.allowedTabs = user.allowedTabs || [];
        token.allowedProducts = user.allowedProducts || [];
        token.userType = user.userType || "tenant_admin";
        token.slsmanCodes = Array.isArray(user.slsmanCodes) ? user.slsmanCodes : [];
        token.hasGlAccess = user.hasGlAccess !== false;
        token.tenants = Array.isArray(user.tenants) ? sessionTenantOpts(user.tenants) : [];
      }
      token.forceDemo = isForcedDemoUser({
        // Auth.js JWT is Record<string, unknown> & JWT → forceDemo widens to unknown
        forceDemo: !!token.forceDemo,
        username: String(token.username || ""),
      });
      const resolved = resolveSessionDemoMode({
        isMaster: !!token.isMaster,
        forceDemo: !!token.forceDemo,
        tokenDemoMode: token.demoMode,
        trigger: trigger,
        session: session,
        cookieValue: readDemoCookieRaw(),
      });
      token.demoMode = resolved.demoMode;
      if (
        resolved.shouldWriteCookie &&
        jwtMayWriteDemoCookie({
          hasUser: !!user,
          trigger: trigger,
          userId: token.userId,
          username: token.username,
        })
      ) {
        writeDemoCookie(resolved.demoMode);
      }
      if (trigger === "update" && session && typeof session === "object") {
        const rec = session as { tenantId?: string; tenantSelection?: string };
        const userId = String(token.userId || "");
        const isMaster = !!token.isMaster;
        const forceDemo = !!token.forceDemo;
        if (!userId) return token;
        const memberships = await listMembershipTenants(userId);
        const membershipIds = allowedIdsFromMemberships(memberships);
        const previousSelection = token.tenantSelection ? String(token.tenantSelection) : null;
        if ("tenantSelection" in rec) {
          token.tenantSelection = sanitizeJwtTenantSelection(
            rec.tenantSelection,
            membershipIds,
            previousSelection,
            { isMaster: isMaster, forceDemo: forceDemo }
          );
        }
        if (!("tenantId" in rec)) return token;
        const nextId = String(rec.tenantId || "").trim();
        if (!nextId) return token;
        const tenant = await userCanActivateTenant({
          userId: userId,
          isMaster: isMaster,
          tenantId: nextId,
        });
        if (!tenant) {
          token.tenantSelection = previousSelection;
          return token;
        }
        token.tenantId = tenant.id;
        token.tenantCompanyTag = tenant.company_tag;
        token.tenantName = tenant.name;
        if (!("tenantSelection" in rec) || String(token.tenantSelection || "") !== ALL_TENANTS_SELECTION) {
          token.tenantSelection = tenant.id;
        }
        token.allowedTabs = tabsForActiveTenant({
          isMaster: isMaster,
          tenantId: tenant.id,
          memberships: memberships,
        });
        token.allowedProducts = await productsForActiveTenant({
          isMaster: isMaster,
          forceDemo: forceDemo,
          tenantId: tenant.id,
          userId: userId,
          username: String(token.username || ""),
        });
        const salesmanScope = await salesmanScopeForSession({
          userId: userId,
          username: String(token.username || ""),
          isMaster: isMaster,
          forceDemo: forceDemo,
          tenantId: tenant.id,
          memberships: memberships,
        });
        token.userType = salesmanScope.userType;
        token.slsmanCodes = salesmanScope.slsmanCodes;
        token.hasGlAccess = await glAccessForSession({
          userId: userId,
          isMaster: isMaster,
          forceDemo: forceDemo,
          memberships: memberships,
        });
        const pickable = await pickableTenantsForUser({ userId: userId, isMaster: isMaster });
        token.tenants = jwtTenantsFromRows(pickable);
      }
      return token;
    },
  },
});
