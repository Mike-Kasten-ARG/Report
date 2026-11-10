import { NextResponse } from "next/server";
import { auth } from "../../../auth";
import { crmAuthenticatedActor, type CrmBookScope, serializeCrmBookScope } from "../auth/crmAcl";
import { resolveStoredCrmBookScope } from "../auth/crmRolesStore";
import { isForcedDemoUser } from "../demo/forceFlag";
import {
  assertLiveSessionTenant,
  getAuthSession,
  getSessionTenant,
  requireProductSession,
  TenantAuthError,
} from "../auth/sessionTenant";
import {
  ALL_TENANTS_SELECTION,
  PICK_ONE_COMPANY,
  PICK_ONE_TENANT,
  PICK_ONE_TENANT_CODE,
  PICK_ONE_TENANT_STATUS,
  TENANT_NOT_IN_MEMBERSHIPS,
  TENANT_REQUEST_PARAM_KEYS,
} from "../tenantScopeConstants";
import { resolveCrmTenantId } from "./accountsModel";
import { applyStoredCrmPreview } from "./rolePreviewApply";

export { PICK_ONE_COMPANY };

export function denyCrmTenantResponse(error?: unknown): NextResponse {
  if (error instanceof TenantAuthError) {
    const body: { error: string; code?: string } = { error: crmApiAuthErrorMessage(error) };
    if (error.message === PICK_ONE_TENANT) body.code = PICK_ONE_TENANT_CODE;
    return NextResponse.json(body, { status: error.status });
  }
  return NextResponse.json({ error: "Select a tenant" }, { status: 403 });
}

export function crmApiAuthErrorMessage(error: TenantAuthError): string {
  return error.message === PICK_ONE_TENANT ? PICK_ONE_COMPANY : error.message;
}

export async function crmAccountsTenantId(): Promise<string> {
  await assertLiveSessionTenant();
  const session = await getAuthSession();
  const user = session && session.user;
  const tenantId = resolveCrmTenantId({
    tenantId: user && user.tenantId != null ? String(user.tenantId) : null,
    tenantCompanyTag: user && user.tenantCompanyTag != null ? String(user.tenantCompanyTag) : null,
  });
  if (!tenantId) {
    throw new TenantAuthError(403, "Select a tenant");
  }
  return tenantId;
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

/**
 * Combined/All mode for non-masters (companyTag conceptually null).
 * JWT-only — no tenant or CRM SQL. Masters / demo / single-tenant stay open.
 */
export function shouldBlockLegacyCombined(
  session: {
    isMaster: boolean;
    forceDemo: boolean;
    demoMode: boolean;
    username: string;
    tenantSelection: string | null;
    allowedTenantIds: string[];
  },
  request?: Request
): boolean {
  if (session.isMaster) return false;
  if (isForcedDemoUser({ forceDemo: session.forceDemo, username: session.username })) return false;
  if (session.demoMode) return false;
  const selector = crmRequestTenantSelector(request);
  if (selector.present && selector.raw && selector.raw.toLowerCase() !== ALL_TENANTS_SELECTION) {
    return false;
  }
  const jwtSel = String(session.tenantSelection || "").trim();
  if (jwtSel && jwtSel.toLowerCase() !== ALL_TENANTS_SELECTION) return false;
  return session.allowedTenantIds.length > 1;
}

export async function crmPageSelectTenantDenied(): Promise<boolean> {
  const authSession = await getAuthSession();
  const user = authSession && authSession.user;
  if (!user) return false;
  const tenantId = resolveCrmTenantId({
    tenantId: user.tenantId != null ? String(user.tenantId) : null,
    tenantCompanyTag: user.tenantCompanyTag != null ? String(user.tenantCompanyTag) : null,
  });
  return !tenantId;
}

export async function crmPageCombinedDenied(request?: Request): Promise<boolean> {
  const authSession = await getAuthSession();
  const user = authSession && authSession.user;
  if (!user) return false;
  return shouldBlockLegacyCombined(
    {
      username: String(user.username || ""),
      isMaster: !!user.isMaster,
      forceDemo: !!user.forceDemo,
      demoMode: !!user.demoMode,
      allowedTenantIds: jwtAllowedTenantIds(user.allowedTenantIds),
      tenantSelection: jwtTenantSelection(user.tenantSelection),
    },
    request
  );
}

/** Combined All-mode or a Master with no tenant — CRM pages show a notice, no book SQL. */
export async function crmPageDenied(request?: Request): Promise<boolean> {
  if (await crmPageSelectTenantDenied()) return true;
  return crmPageCombinedDenied(request);
}

export async function resolveCrmPageContext(): Promise<{
  tenantId: string;
  companyTag: string;
  scope: CrmBookScope;
}> {
  if (await crmPageSelectTenantDenied()) {
    throw new TenantAuthError(403, "Select a tenant");
  }
  if (await crmPageCombinedDenied()) {
    throw new TenantAuthError(PICK_ONE_TENANT_STATUS, PICK_ONE_TENANT);
  }
  const session = await auth();
  const user = session && session.user;
  const tenantId = await crmAccountsTenantId();
  const companyTag = String((user && user.tenantCompanyTag) || "").trim();
  const scope = await resolveSessionCrmScope({ tenantId: tenantId, companyTag: companyTag });
  return { tenantId: tenantId, companyTag: companyTag, scope: scope };
}

/** Present even when ?tenant= is blank — unlike requestedTenantFromRequest, which drops empties. */
export function crmRequestTenantSelector(request?: Request): { present: boolean; raw: string } {
  if (!request) return { present: false, raw: "" };
  let search: URLSearchParams;
  try {
    search = new URL(request.url).searchParams;
  } catch {
    return { present: false, raw: "" };
  }
  let present = false;
  let raw = "";
  for (let i = 0; i < TENANT_REQUEST_PARAM_KEYS.length; i++) {
    const key = TENANT_REQUEST_PARAM_KEYS[i];
    if (!search.has(key)) continue;
    present = true;
    const values = search.getAll(key);
    for (let j = 0; j < values.length; j++) {
      const token = String(values[j] || "").trim();
      if (token) {
        raw = token;
        break;
      }
    }
    if (raw) break;
  }
  return { present: present, raw: raw };
}

export function crmExplicitTenantMatchesSession(opts: {
  raw: string;
  tenantId: string;
  companyTag: string;
}): boolean {
  const raw = String(opts.raw || "").trim();
  if (!raw) return false;
  if (raw.toLowerCase() === ALL_TENANTS_SELECTION) return true;
  const tenantId = String(opts.tenantId || "").trim();
  const companyTag = String(opts.companyTag || "").trim();
  if (raw === tenantId) return true;
  if (companyTag && raw.toLowerCase() === companyTag.toLowerCase()) return true;
  const resolved = resolveCrmTenantId({ tenantId: raw, tenantCompanyTag: raw });
  return !!(resolved && resolved === tenantId);
}

/** Master ?tenant= may name any JWT membership, not only the active JWT tenant. */
export async function crmCompanyTagForOverride(tenantId: string): Promise<string | null> {
  const id = String(tenantId || "").trim();
  if (!id) return null;
  const { lookupActiveSessionTenant } = await import("../auth/activeSessionTenant");
  const live = await lookupActiveSessionTenant(id);
  const tag = String((live && live.company_tag) || "").trim();
  if (!live || !tag) return null;
  return tag;
}

export function crmMasterMembershipTenantId(opts: {
  raw: string;
  allowedTenantIds?: unknown;
}): string | null {
  const raw = String(opts.raw || "").trim();
  if (!raw || raw.toLowerCase() === ALL_TENANTS_SELECTION) return null;
  const allowed = jwtAllowedTenantIds(opts.allowedTenantIds);
  const resolved = resolveCrmTenantId({ tenantId: raw, tenantCompanyTag: raw });
  for (let i = 0; i < allowed.length; i++) {
    const id = allowed[i];
    if (raw === id || (resolved && resolved === id)) return id;
  }
  return null;
}

function jwtAllowedTenantIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (let i = 0; i < value.length; i++) {
    const id = String(value[i] || "").trim();
    if (id) out.push(id);
  }
  return out;
}

function jwtTenantSelection(value: unknown): string | null {
  const token = String(value == null ? "" : value).trim();
  return token || null;
}

export async function requireCrmAccountsApi(request?: Request): Promise<
  | {
      ok: true;
      tenantId: string;
      companyTag: string;
      userId: string;
      username: string;
      isMaster: boolean;
      scope: CrmBookScope;
    }
  | { ok: false; response: NextResponse }
> {
  const gated = await requireProductSession("crm");
  if (!gated.ok) return gated;
  const selector = crmRequestTenantSelector(request);
  if (selector.present && !selector.raw) {
    return { ok: false, response: denyCrmTenantResponse() };
  }
  const authSession = await getAuthSession();
  const authUser = authSession && authSession.user;
  const allowedTenantIds = jwtAllowedTenantIds(authUser && authUser.allowedTenantIds);
  if (
    shouldBlockLegacyCombined(
      {
        username: gated.username,
        isMaster: gated.isMaster,
        forceDemo: !!(authUser && authUser.forceDemo),
        demoMode: !!(authUser && authUser.demoMode),
        allowedTenantIds: allowedTenantIds,
        tenantSelection: jwtTenantSelection(authUser && authUser.tenantSelection),
      },
      request
    )
  ) {
    return {
      ok: false,
      response: denyCrmTenantResponse(new TenantAuthError(PICK_ONE_TENANT_STATUS, PICK_ONE_TENANT)),
    };
  }
  let sessionTenant;
  try {
    sessionTenant = await getSessionTenant(request);
  } catch (e) {
    if (e instanceof TenantAuthError) {
      return { ok: false, response: denyCrmTenantResponse(e) };
    }
    throw e;
  }
  let tenantId = resolveCrmTenantId({
    tenantId: sessionTenant.tenantId,
    tenantCompanyTag: sessionTenant.tenantCompanyTag,
  });
  if (!tenantId) {
    return { ok: false, response: denyCrmTenantResponse() };
  }
  let companyTag = String(sessionTenant.tenantCompanyTag || "").trim();
  if (
    selector.present &&
    selector.raw &&
    selector.raw.toLowerCase() !== ALL_TENANTS_SELECTION &&
    !crmExplicitTenantMatchesSession({ raw: selector.raw, tenantId: tenantId, companyTag: companyTag })
  ) {
    const membershipId = gated.isMaster
      ? crmMasterMembershipTenantId({ raw: selector.raw, allowedTenantIds: allowedTenantIds })
      : null;
    if (!membershipId) {
      return { ok: false, response: NextResponse.json({ error: TENANT_NOT_IN_MEMBERSHIPS }, { status: 403 }) };
    }
    const overrideTag = await crmCompanyTagForOverride(membershipId);
    if (!overrideTag) {
      return { ok: false, response: denyCrmTenantResponse() };
    }
    tenantId = membershipId;
    companyTag = overrideTag;
  }
  const scope = await resolveSessionCrmScope({
    isMaster: gated.isMaster,
    userId: gated.userId,
    username: gated.username,
    tenantId: tenantId,
    companyTag: companyTag,
  });
  const actor = crmAuthenticatedActor({
    userId: gated.userId,
    username: gated.username,
    name: gated.name,
  });
  return {
    ok: true,
    tenantId: tenantId,
    companyTag: companyTag,
    userId: actor.actorId || gated.userId,
    username: actor.actorLabel,
    isMaster: gated.isMaster,
    scope: scope,
  };
}

export function crmScopePayload(scope: CrmBookScope) {
  return serializeCrmBookScope(scope);
}
