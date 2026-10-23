import { canUseCrmAsk } from "../auth/crmAcl";
import { canAccessCrmForTenantUser } from "../auth/crmUserAccess";
import { canAccessProduct } from "../auth/productAccess";
import { canAccessCollectionsProduct } from "../collections/productAccess";
import { canAccessTab, ASK_MIKE_TAB_ID } from "../nav/tabs";
import { resolveAskCrmActor } from "../ask/crmPipelineAnswer";
import { demoEnabledFromUser } from "../demo/overlay";
import { isForcedDemoUser } from "../demo/forceFlag";
import type { SessionTenant } from "../auth/sessionTenant";
import type { AskSendSurface } from "./types";

export type SendToMeActor = {
  userId?: string | null;
  username?: string | null;
  isMaster?: boolean;
  is_master?: boolean;
  forceDemo?: boolean;
  force_demo?: boolean;
  demoMode?: boolean;
  allowedTabs?: string[] | null;
  allowedProducts?: string[] | null;
  hasGlAccess?: boolean;
};

export function sendToMeDemoBlocked(user?: SendToMeActor | null): boolean {
  if (!user) return false;
  if (isForcedDemoUser(user)) return true;
  if (demoEnabledFromUser(user)) return true;
  return false;
}

export function canAccessBiSendToMe(user?: SendToMeActor | null): boolean {
  if (!user) return false;
  return canAccessTab(
    {
      isMaster: !!(user.isMaster || user.is_master),
      allowedTabs: user.allowedTabs,
      hasGlAccess: user.hasGlAccess,
    },
    ASK_MIKE_TAB_ID
  );
}

export function canAccessCollectionsSendToMe(user?: SendToMeActor | null): boolean {
  if (!user) return false;
  return canAccessCollectionsProduct({
    isMaster: user.isMaster,
    is_master: user.is_master,
    forceDemo: user.forceDemo,
    force_demo: user.force_demo,
    username: user.username,
    allowedProducts: user.allowedProducts,
  });
}

export async function canAccessCrmSendToMe(opts: {
  user?: SendToMeActor | null;
  tenant?: SessionTenant | null;
}): Promise<boolean> {
  const user = opts.user;
  if (!user) return false;
  const product = canAccessProduct(
    {
      isMaster: user.isMaster,
      is_master: user.is_master,
      forceDemo: user.forceDemo,
      force_demo: user.force_demo,
      username: user.username,
      allowedProducts: user.allowedProducts,
    },
    "crm"
  );
  const grant = canAccessCrmForTenantUser({
    isMaster: user.isMaster,
    is_master: user.is_master,
    forceDemo: user.forceDemo,
    force_demo: user.force_demo,
    username: user.username,
    allowedProducts: user.allowedProducts,
    tenantCrm: Array.isArray(user.allowedProducts)
      ? user.allowedProducts.indexOf("crm") >= 0
      : null,
  });
  if (!product || !grant) return false;
  const tenant = opts.tenant;
  const actor = await resolveAskCrmActor({
    sessionTenant: tenant
      ? {
          userId: tenant.userId,
          username: tenant.username,
          isMaster: tenant.isMaster,
          forceDemo: tenant.forceDemo,
          allowedProducts: tenant.allowedProducts,
          tenantId: tenant.tenantId,
          tenantCompanyTag: tenant.tenantCompanyTag,
        }
      : {
          userId: user.userId,
          username: user.username,
          isMaster: !!(user.isMaster || user.is_master),
          forceDemo: !!(user.forceDemo || user.force_demo),
          allowedProducts: user.allowedProducts,
        },
    tenantId: tenant ? tenant.tenantId : "",
    companyTag: tenant ? tenant.tenantCompanyTag : "",
  });
  if (!actor.productAllowed || !actor.allowCrmTools) return false;
  return canUseCrmAsk(actor.crmScope);
}

export async function assertSendToMeSurfaceAccess(opts: {
  surface: AskSendSurface;
  user?: SendToMeActor | null;
  tenant?: SessionTenant | null;
}): Promise<boolean> {
  if (opts.surface === "bi") return canAccessBiSendToMe(opts.user);
  if (opts.surface === "collections") return canAccessCollectionsSendToMe(opts.user);
  return canAccessCrmSendToMe({ user: opts.user, tenant: opts.tenant });
}
