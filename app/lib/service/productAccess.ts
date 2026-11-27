/**
 * AskMike Service product gate (pure; safe in middleware, pages and routes).
 *
 * Hidden launch (CPO): Masters only. Tenants, Demo login, and forced-demo non-Masters
 * do not see it. A Master with force_demo still sees it (same as other loginMasterOnly
 * products); API JSON still goes through demoJson.
 * The PRODUCTS row is `loginMasterOnly`, so middleware already refuses non-Masters for
 * /service and /api/service. Pages add requireServicePage(); routes add requireServiceTenant().
 *
 * Sell switch (PR 8, Mike approves): flip SERVICE_OPEN_TO_TENANTS, move the PRODUCTS row to a
 * tenant entitlement backed by public.service_tenant_access (loadServiceTenantAccess in ./db),
 * and add the Master checkbox. tenant_product_access is never altered.
 */

import { sessionAllowsMaster } from "../auth/productAccess";

export const SERVICE_PRODUCT_ID = "service" as const;

/** false = Masters only. Flipping this is the sell switch and needs Mike's OK. */
export const SERVICE_OPEN_TO_TENANTS = false;

export type ServiceAccessUser = {
  isMaster?: boolean;
  is_master?: boolean;
  forceDemo?: boolean;
  force_demo?: boolean;
  /** service_tenant_access.enabled for the selected tenant (ignored while hidden). */
  serviceEnabled?: boolean | null;
};

export function canAccessServiceProduct(user: ServiceAccessUser | null | undefined): boolean {
  if (!user) return false;
  if (sessionAllowsMaster(user)) return true;
  if (!SERVICE_OPEN_TO_TENANTS) return false;
  if (user.forceDemo || user.force_demo) return false;
  return user.serviceEnabled === true;
}
