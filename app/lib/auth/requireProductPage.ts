import type { Session } from "next-auth";
import { redirect } from "next/navigation";
import { canAccessProduct, type ProductAccessId } from "./productAccess";
import { firstAllowedProductHref } from "../products";
import { assertLiveSessionUser } from "./liveSessionUser";
import { assertLiveLoginTenantMembership, getAuthSession, TenantAuthError } from "./sessionTenant";
import { EMPTY_TENANT_SCOPE, TENANT_NOT_IN_MEMBERSHIPS } from "../tenantScopeConstants";

/**
 * Live user + login-tenant membership. Inactive → /login.
 * Revoked / empty live set → tenant picker. Empty JWT tenant is allowed
 * (CRM #456 empty-tenant fallback).
 */
export async function requireLiveSessionOrRedirect(): Promise<Session> {
  const session = await getAuthSession();
  const user = session && session.user;
  if (!user || !(user.userId || user.username)) {
    redirect("/login");
  }
  if (user.userId) {
    try {
      await assertLiveSessionUser(String(user.userId));
      await assertLiveLoginTenantMembership({
        userId: user.userId,
        isMaster: user.isMaster,
        forceDemo: user.forceDemo,
        demoMode: user.demoMode,
        tenantId: user.tenantId,
      });
    } catch (e) {
      if (e instanceof TenantAuthError && e.status === 401) {
        redirect("/login");
      }
      if (
        e instanceof TenantAuthError &&
        (e.message === TENANT_NOT_IN_MEMBERSHIPS || e.message === EMPTY_TENANT_SCOPE)
      ) {
        redirect("/login/select-tenant");
      }
      throw e;
    }
  }
  return session as Session;
}

/** Page-level product gate. Master always passes. Everyone else follows tenant flags. */
export async function requireProductPage(productId: ProductAccessId) {
  const session = await requireLiveSessionOrRedirect();
  const user = session && session.user;
  const access = {
    isMaster: !!(user && user.isMaster),
    forceDemo: !!(user && user.forceDemo),
    username: user && user.username ? String(user.username) : "",
    allowedProducts: user && Array.isArray(user.allowedProducts) ? user.allowedProducts.map(String) : null,
  };
  if (canAccessProduct(access, productId)) return;
  const next = firstAllowedProductHref(access);
  redirect(next || "/no-access");
}
