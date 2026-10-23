import { redirect } from "next/navigation";
import { canAccessProduct, type ProductAccessId } from "./productAccess";
import { firstAllowedProductHref } from "../products";
import { assertLiveSessionUser } from "./liveSessionUser";
import { assertLiveLoginTenantMembership, getAuthSession, TenantAuthError } from "./sessionTenant";
import { EMPTY_TENANT_SCOPE, TENANT_NOT_IN_MEMBERSHIPS } from "../tenantScopeConstants";
import { LOGIN_EXPIRED_PATH } from "./signOutCookies";

/**
 * Live user + login-tenant membership. Inactive / deleted → /login/expired
 * (Route Handler clears leftover JWT cookies). Revoked / empty live set →
 * tenant picker. Empty JWT tenant stays on the page (CRM data paths fail-close via #456).
 */
export async function requireLiveSessionOrRedirect() {
  const session = await getAuthSession();
  if (!session) {
    redirect(LOGIN_EXPIRED_PATH);
  }
  const user = session.user;
  if (!user || !(user.userId || user.username)) {
    redirect(LOGIN_EXPIRED_PATH);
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
        redirect(LOGIN_EXPIRED_PATH);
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
  return session;
}

/** Page-level product gate. Inactive → /login/expired. Master always passes product flags. */
export async function requireProductPage(productId: ProductAccessId) {
  const session = await requireLiveSessionOrRedirect();
  const user = session.user;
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
