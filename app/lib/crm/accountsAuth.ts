import { NextResponse } from "next/server";
import { auth } from "../../../auth";
import { crmAuthenticatedActor, type CrmBookScope, serializeCrmBookScope } from "../auth/crmAcl";
import { resolveStoredCrmBookScope } from "../auth/crmRolesStore";
import { isForcedDemoUser } from "../demo/forceFlag";
import { assertLiveSessionUser } from "../auth/liveSessionUser";
import {
  assertLiveLoginTenantMembership,
  getAuthSession,
  requireProductSession,
} from "../auth/sessionTenant";
import { resolveCrmTenantId } from "./accountsModel";
import { applyStoredCrmPreview } from "./rolePreviewApply";

export async function crmAccountsTenantId(): Promise<string> {
  const session = await getAuthSession();
  const user = session && session.user;
  if (user && user.userId) {
    await assertLiveSessionUser(String(user.userId));
    await assertLiveLoginTenantMembership({
      userId: user.userId,
      isMaster: user.isMaster,
      forceDemo: user.forceDemo,
      demoMode: user.demoMode,
      tenantId: user.tenantId,
    });
  }
  return resolveCrmTenantId({
    tenantId: user && user.tenantId != null ? String(user.tenantId) : null,
    tenantCompanyTag: user && user.tenantCompanyTag != null ? String(user.tenantCompanyTag) : null,
  });
}

export async function resolveSessionCrmScope(opts?: {
  isMaster?: boolean;
  forceDemo?: boolean;
  userId?: string;
  username?: string;
  tenantId?: string;
  companyTag?: string;
}): Promise<CrmBookScope> {
  const session = await auth();
  const user = session && session.user;
  const tenantId = opts && opts.tenantId ? opts.tenantId : await crmAccountsTenantId();
  const isMaster = opts && opts.isMaster != null ? opts.isMaster : !!(user && user.isMaster);
  const forceDemo = opts && opts.forceDemo != null ? !!opts.forceDemo : isForcedDemoUser(user);
  const companyTag = (opts && opts.companyTag) || (user && user.tenantCompanyTag) || "";
  const live = await resolveStoredCrmBookScope({
    isMaster: isMaster,
    forceDemo: forceDemo,
    userId: (opts && opts.userId) || (user && user.userId) || "",
    username: (opts && opts.username) || (user && user.username) || "",
    tenantId: tenantId,
    companyTag: companyTag,
  });
  const previewed = await applyStoredCrmPreview({
    live: live,
    isMaster: isMaster,
    tenantId: tenantId,
    companyTag: companyTag,
  });
  return previewed.scope;
}

export async function resolveCrmPageContext(): Promise<{ tenantId: string; scope: CrmBookScope }> {
  const tenantId = await crmAccountsTenantId();
  const scope = await resolveSessionCrmScope({ tenantId: tenantId });
  return { tenantId: tenantId, scope: scope };
}

export async function requireCrmAccountsApi(): Promise<
  | { ok: true; tenantId: string; userId: string; username: string; isMaster: boolean; scope: CrmBookScope }
  | { ok: false; response: NextResponse }
> {
  const gated = await requireProductSession("crm");
  if (!gated.ok) return gated;
  const tenantId = await crmAccountsTenantId();
  const scope = await resolveSessionCrmScope({
    isMaster: gated.isMaster,
    userId: gated.userId,
    username: gated.username,
    tenantId: tenantId,
  });
  const actor = crmAuthenticatedActor({
    userId: gated.userId,
    username: gated.username,
    name: gated.name,
  });
  return {
    ok: true,
    tenantId: tenantId,
    userId: actor.actorId || gated.userId,
    username: actor.actorLabel,
    isMaster: gated.isMaster,
    scope: scope,
  };
}

export function crmScopePayload(scope: CrmBookScope) {
  return serializeCrmBookScope(scope);
}
