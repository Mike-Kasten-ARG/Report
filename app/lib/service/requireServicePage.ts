import { redirect } from "next/navigation";
import { requireLiveSessionOrRedirect } from "../auth/requireProductPage";
import { firstAllowedProductHref } from "../products";
import { canAccessServiceProduct } from "./productAccess";

/**
 * Page-level gate for /service (requireProductPage-style). Middleware already refuses
 * non-Masters (loginMasterOnly); this is the second lock. Non-Masters go to their first
 * allowed product, never to a page that names AskMike Service.
 */
export type ServiceLiveSession = Awaited<ReturnType<typeof requireLiveSessionOrRedirect>>;

/**
 * Pass the session from `requireLiveSessionOrRedirect()` called in the page or layout itself,
 * so the live-gate inventory test sees the gate in the file. Without one, it runs the gate here.
 */
export async function requireServicePage(liveSession?: ServiceLiveSession) {
  const session = liveSession || (await requireLiveSessionOrRedirect());
  const user = session.user;
  const access = {
    isMaster: !!(user && user.isMaster),
    forceDemo: !!(user && user.forceDemo),
    username: user && user.username ? String(user.username) : "",
    allowedProducts: user && Array.isArray(user.allowedProducts) ? user.allowedProducts.map(String) : null,
  };
  if (canAccessServiceProduct(access)) {
    return {
      isMaster: access.isMaster,
      tenantId: user && user.tenantId ? String(user.tenantId) : "",
      tenantName: user && user.tenantName ? String(user.tenantName) : "",
      tenantSelection: user && user.tenantSelection ? String(user.tenantSelection) : "",
    };
  }
  redirect(firstAllowedProductHref(access) || "/no-access");
}
