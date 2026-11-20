import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import {
  canAccessProduct,
  effectiveProductsForSelection,
  productIdsForTenantClaim,
  sessionAllowsDemoProducts,
  sessionAllowsMaster,
  type ProductAccessId,
} from "./productAccess";
import { loadAllowedProductIds } from "./productAccessStore";
import { gatedProductIdForPath } from "../products";
import { canAccessTab } from "../nav/tabs";
import {
  resolveRequestSalesmanScope,
  uniqueSlsmanCodes,
  type SalesmanScope,
} from "./salesmanFilter";
import { bindRequestSalesmanScope } from "./salesmanRequestScope";
import { peekBoundTenantScopeForRequest } from "./tenantRequestScope";
import {
  ALL_TENANTS_SELECTION,
  PICK_ONE_TENANT,
  PICK_ONE_TENANT_STATUS,
  TENANT_NOT_IN_MEMBERSHIPS,
} from "../tenantScopeConstants";
import { TenantAuthError } from "./tenantAuthError";

export { TenantAuthError };
import {
  installLiveSessionTenantForTests,
  runWithActiveTenantRequestCache,
} from "./activeSessionTenantState";
import {
  assertLiveSessionUser,
  installLiveSessionUserForTests,
  isLiveSessionUserTestHook,
  runWithLiveSessionUserRequestCache,
} from "./liveSessionUser";
/**
 * How dashboards read the selected tenant (BI 1.1 filter contract).
 * `tenantId` / `tenantCompanyTag` come from the Auth.js session (JWT), set by
 * `useSession().update({ tenantId })` from the left-rail Tenant filter.
 * List/display live in `tenantFilter.ts`. Do not read tenant from URL params.
 */
export type SessionTenant = {
  userId: string;
  username: string;
  isMaster: boolean;
  forceDemo?: boolean;
  demoMode?: boolean;
  tenantId: string;
  tenantCompanyTag: string;
  tenantName: string;
  /** UC8: 'all' = combined default for multi-tenant users; else the last-selected uuid. */
  tenantSelection?: string | null;
  // TODO(v2): later IN (selected ids/tags) for combined reporting. Do not implement IN lists in v1.
  allowedTenantIds: string[];
  allowedTabs: string[] | null;
  allowedProducts: string[] | null;
  productsByTenant?: Record<string, string[]>;
  userType: string;
  slsmanCodes: string[];
  salesmanScope: SalesmanScope;
  /** Membership-wide. false when every tenant has a salesman restriction. */
  hasGlAccess?: boolean;
};

function sessionSlsmanCodes(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return allowedIds(value);
}

export const INTERNAL_BRIEF_COMPANY_TAG_HEADER = "x-mcubed-company-tag";
export const INTERNAL_BRIEF_SALESMAN_SCOPE_HEADER = "x-mcubed-salesman-scope";
/** Verified with timingSafeEqual against HMAC-SHA256(CRON_SECRET). Strip on nested non-internal GETs. */
export const INTERNAL_BRIEF_SECRET_HEADER = "x-mcubed-internal-secret";
/** Domain-separated HMAC message. Derived value must never equal CRON_SECRET itself. */
export const INTERNAL_BRIEF_SECRET_INFO = "askmike:briefing.internal:v1";
/** JSON body when CRON_SECRET is missing/empty. Do not mention the derived value. */
export const INTERNAL_BRIEF_NOT_CONFIGURED = "Service unavailable";

export function headersWithoutInternalBriefSecret(headers: Headers): Headers {
  const next = new Headers(headers);
  next.delete(INTERNAL_BRIEF_SECRET_HEADER);
  return next;
}

/**
 * HMAC-SHA256(key=CRON_SECRET, msg=INTERNAL_BRIEF_SECRET_INFO) as hex.
 * Null when CRON_SECRET is missing or empty — fail closed, no hostname-only trust.
 */
export function internalBriefSecret(): string | null {
  const cron = String(process.env.CRON_SECRET || "").trim();
  if (!cron) return null;
  return createHmac("sha256", cron).update(INTERNAL_BRIEF_SECRET_INFO, "utf8").digest("hex");
}

export function requireBriefingInternalSecret(): string {
  const secret = internalBriefSecret();
  if (!secret) {
    throw new Error(INTERNAL_BRIEF_NOT_CONFIGURED);
  }
  return secret;
}

/** Route-level fail-closed: 503 JSON before any briefing work/sends. */
export function briefingInternalSecretMissingResponse(): NextResponse | null {
  if (internalBriefSecret()) return null;
  return NextResponse.json({ error: INTERNAL_BRIEF_NOT_CONFIGURED }, { status: 503 });
}

function timingSafeStringEqual(left: string, right: string): boolean {
  const a = Buffer.from(left, "utf8");
  const b = Buffer.from(right, "utf8");
  if (a.length !== b.length) {
    const dummy = a.length > 0 ? a : b;
    if (dummy.length > 0) timingSafeEqual(dummy, dummy);
    return false;
  }
  if (a.length === 0) return false;
  return timingSafeEqual(a, b);
}

function internalBriefSecretAuthorized(request: Request): boolean {
  const expected = internalBriefSecret();
  if (!expected) return false;
  const provided = String(request.headers.get(INTERNAL_BRIEF_SECRET_HEADER) || "").trim();
  if (!provided) return false;
  return timingSafeStringEqual(provided, expected);
}

/**
 * Actor carried on briefing.internal requests. `company` is unrestricted
 * (cron / tenant-wide jobs that already require master/admin). `user` is the
 * JWT salesman fields for that tenant — same mapping as getSessionTenant.
 */
export type InternalBriefActor = {
  kind: "company" | "user";
  /** Owner user id. Combined internal requests resolve per-tenant rows from this. */
  userId?: string;
  isMaster?: boolean;
  forceDemo?: boolean;
  userType?: string | null;
  slsmanCodes?: string[] | null;
};

export const COMPANY_LEVEL_INTERNAL_BRIEF_ACTOR: InternalBriefActor = { kind: "company" };

export const FAIL_CLOSED_INTERNAL_BRIEF_ACTOR: InternalBriefActor = {
  kind: "user",
  userType: "salesman",
  slsmanCodes: [],
};

export function internalBriefActorFromSession(user: {
  isMaster?: boolean;
  forceDemo?: boolean;
  userType?: string | null;
  slsmanCodes?: string[] | null;
}): InternalBriefActor {
  return {
    kind: "user",
    isMaster: !!user.isMaster,
    forceDemo: !!user.forceDemo,
    userType: String(user.userType || "tenant_admin"),
    slsmanCodes: sessionSlsmanCodes(user.slsmanCodes),
  };
}

/** Nested handlers: never upgrade to company-level / isMaster unless the parent already was. */
export function internalBriefActorFromScope(scope: SalesmanScope | null | undefined): InternalBriefActor {
  if (!scope) return FAIL_CLOSED_INTERNAL_BRIEF_ACTOR;
  if (scope.mode === "forced") {
    return {
      kind: "user",
      userType: "salesman",
      slsmanCodes: uniqueSlsmanCodes(scope.assignedCodes),
    };
  }
  return {
    kind: "user",
    isMaster: scope.userType === "master",
    forceDemo: scope.userType === "demo",
    userType: scope.userType === "salesman" ? "salesman" : "tenant_admin",
    slsmanCodes: [],
  };
}

export function readInternalBriefActor(request: Request): InternalBriefActor | null {
  return parseInternalBriefSalesmanScopeHeader(request.headers.get(INTERNAL_BRIEF_SALESMAN_SCOPE_HEADER));
}

/**
 * Nested GET for Ask/report tools. Only stays on briefing.internal when the
 * parent is already a verified internal request (host + derived secret, same
 * check requireApiTenant uses). Never promotes a user/session request.
 * Re-applies companyTag, actor, and the derived secret via internalBriefRequest.
 */
export function nestedInternalBriefRequest(
  request: Request,
  path: string,
  companyTag: string | null | undefined,
  actor: InternalBriefActor | null
): Request {
  if (!isInternalBriefRequest(request)) {
    return new Request("http://ask.local" + path, {
      headers: headersWithoutInternalBriefSecret(request.headers),
      method: "GET",
    });
  }
  return internalBriefRequest(request, path, String(companyTag || "").trim(), actor);
}

function actorBindUser(actor: InternalBriefActor): {
  isMaster?: boolean;
  forceDemo?: boolean;
  userType?: string | null;
  slsmanCodes?: string[] | null;
} {
  if (actor.kind === "company") return { isMaster: true };
  return {
    isMaster: !!actor.isMaster,
    forceDemo: !!actor.forceDemo,
    userType: actor.userType,
    slsmanCodes: Array.isArray(actor.slsmanCodes) ? actor.slsmanCodes : [],
  };
}

export function encodeInternalBriefSalesmanScope(actor: InternalBriefActor | null | undefined): string | null {
  if (!actor || (actor.kind !== "company" && actor.kind !== "user")) return null;
  if (actor.kind === "company") return JSON.stringify({ kind: "company" });
  const userId = String(actor.userId || "").trim();
  const payload: Record<string, unknown> = {
    kind: "user",
    isMaster: !!actor.isMaster,
    forceDemo: !!actor.forceDemo,
    userType: String(actor.userType || "tenant_admin"),
    slsmanCodes: uniqueSlsmanCodes(actor.slsmanCodes),
  };
  if (userId) payload.userId = userId;
  return JSON.stringify(payload);
}

export function parseInternalBriefSalesmanScopeHeader(value: string | null): InternalBriefActor | null {
  const raw = String(value || "").trim();
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const kind = String(parsed.kind || "").trim();
    if (kind === "company") return { kind: "company" };
    if (kind !== "user") return null;
    if (parsed.slsmanCodes != null && !Array.isArray(parsed.slsmanCodes)) return null;
    const userId = String(parsed.userId || "").trim();
    const actor: InternalBriefActor = {
      kind: "user",
      isMaster: !!parsed.isMaster,
      forceDemo: !!parsed.forceDemo,
      userType: String(parsed.userType || "tenant_admin"),
      slsmanCodes: uniqueSlsmanCodes(parsed.slsmanCodes),
    };
    if (userId) actor.userId = userId;
    return actor;
  } catch {
    return null;
  }
}

export const OWNER_LACKS_ACCESS = "owner lacks access";

export type InternalBriefOwnerActor =
  | { ok: true; actor: InternalBriefActor }
  | { ok: false; error: string };

/** Session send-test may use a schedule tenant only if it is still in the user's allowed set. */
export function sessionMayAccessOwnedTenant(opts: {
  isMaster?: boolean;
  allowedTenantIds?: string[] | null;
  tenantId: string;
}): boolean {
  if (opts.isMaster) return true;
  const wanted = String(opts.tenantId || "").trim();
  if (!wanted) return false;
  const allowed = Array.isArray(opts.allowedTenantIds) ? opts.allowedTenantIds : [];
  for (let i = 0; i < allowed.length; i++) {
    if (String(allowed[i] || "").trim() === wanted) return true;
  }
  return false;
}

/**
 * Cron / scheduled-on-behalf-of-owner: skip when the owner is inactive or
 * cannot activate the tenant. Scope is the same snapshot auth.ts writes into
 * the JWT (resolveSessionSalesmanScope), including the no-row default.
 */
export async function internalBriefActorForOwner(opts: {
  userId?: string | null;
  tenantId?: string | null;
}): Promise<InternalBriefOwnerActor> {
  const userId = String(opts.userId || "").trim();
  const tenantId = String(opts.tenantId || "").trim();
  if (!userId || !tenantId) return { ok: false, error: OWNER_LACKS_ACCESS };
  try {
    const { findUserById, userCanActivateTenant } = await import("./users");
    const { resolveSessionSalesmanScope } = await import("./userSalesmanScope");
    const user = await findUserById(userId);
    if (!user || !user.active) return { ok: false, error: OWNER_LACKS_ACCESS };
    const tenant = await userCanActivateTenant({
      userId: userId,
      isMaster: !!user.is_master,
      tenantId: tenantId,
    });
    if (!tenant) return { ok: false, error: OWNER_LACKS_ACCESS };
    const resolved = await resolveSessionSalesmanScope({
      userId: userId,
      tenantId: tenant.id,
      isMaster: !!user.is_master,
      forceDemo: !!user.force_demo,
      username: user.username || "",
    });
    return {
      ok: true,
      actor: {
        kind: "user",
        userId: userId,
        isMaster: !!user.is_master,
        forceDemo: !!user.force_demo,
        userType: resolved.userType,
        slsmanCodes: resolved.slsmanCodes,
      },
    };
  } catch {
    return { ok: false, error: OWNER_LACKS_ACCESS };
  }
}

type AuthUser = {
  userId?: string;
  username?: unknown;
  name?: unknown;
  isMaster?: unknown;
  forceDemo?: unknown;
  demoMode?: unknown;
  tenantId?: unknown;
  tenantSelection?: unknown;
  tenantCompanyTag?: unknown;
  tenantName?: unknown;
  allowedTenantIds?: unknown;
  allowedTabs?: unknown;
  allowedProducts?: unknown;
  productsByTenant?: unknown;
  userType?: unknown;
  slsmanCodes?: unknown;
  hasGlAccess?: unknown;
  sid?: unknown;
};
type AuthSession = { user?: AuthUser } | null;
type AuthReader = () => Promise<AuthSession>;

let authReaderForTests: AuthReader | null = null;

/** Test hook so regression tests can call the real getSessionTenant without NextAuth. */
export function setSessionAuthForTests(reader: AuthReader | null) {
  authReaderForTests = reader;
  if (reader) {
    installLiveSessionTenantForTests();
    installLiveSessionUserForTests();
  }
}

async function readAuth(): Promise<AuthSession> {
  if (authReaderForTests) return authReaderForTests();
  const { auth } = await import("../../../auth");
  const session = await auth();
  return session as AuthSession;
}

/** Same session reader as getSessionTenant — honors setSessionAuthForTests. */
export async function getAuthSession(): Promise<AuthSession> {
  return readAuth();
}

function overlayTenantFromScope(tenant: SessionTenant, scope: import("../tenant-scope").TenantScope): SessionTenant {
  const primary = scope.primary;
  const codes = Object.prototype.hasOwnProperty.call(scope.salesmanByTenant, primary.tag)
    ? scope.salesmanByTenant[primary.tag]
    : null;
  const userType = codes === null ? "tenant_admin" : "salesman";
  const slsmanCodes = codes || [];
  return {
    ...tenant,
    tenantId: primary.id,
    tenantCompanyTag: primary.tag,
    tenantName: primary.name,
    tenantSelection: primary.id,
    userType: userType,
    slsmanCodes: slsmanCodes,
    salesmanScope: bindAndScope(
      {
        isMaster: tenant.isMaster,
        forceDemo: !!tenant.forceDemo,
        userType: userType,
        slsmanCodes: slsmanCodes,
      },
      true
    ),
  };
}

function bindAndScope(
  user: {
    isMaster?: boolean;
    forceDemo?: boolean;
    userType?: string | null;
    slsmanCodes?: string[] | null;
  } | null,
  sessionExpected: boolean
): SalesmanScope {
  const scope = resolveRequestSalesmanScope(user, { sessionExpected: sessionExpected });
  bindRequestSalesmanScope({ hasSession: sessionExpected, scope: scope });
  return scope;
}

/**
 * Internal briefing.internal actor → bound SalesmanScope, same mapping as
 * requireApiTenant. Missing actor fail-closes. Only kind "company" (and
 * master/Demo/tenant_admin via salesmanScopeFromSession) is tenant-wide.
 */
export function applyInternalBriefActorOrDeny(request: Request):
  | { ok: true; salesmanScope: SalesmanScope }
  | { ok: false } {
  const actor = readInternalBriefActor(request);
  if (!actor) {
    bindAndScope(null, true);
    return { ok: false };
  }
  return { ok: true, salesmanScope: bindAndScope(actorBindUser(actor), true) };
}

export function salesmanByTenantCodesFromScope(scope: SalesmanScope): string[] | null {
  if (scope.mode === "forced") return uniqueSlsmanCodes(scope.assignedCodes);
  return null;
}

export function isInternalBriefHost(request: Request) {
  try {
    return new URL(request.url).hostname === "briefing.internal";
  } catch {
    return false;
  }
}

export function isInternalBriefRequest(request: Request) {
  return isInternalBriefHost(request) && internalBriefSecretAuthorized(request);
}

export function internalBriefRequest(
  request: Request,
  path: string,
  companyTag: string,
  actor: InternalBriefActor | null
) {
  const secret = requireBriefingInternalSecret();
  const headers = headersWithoutInternalBriefSecret(request.headers);
  headers.delete(INTERNAL_BRIEF_SALESMAN_SCOPE_HEADER);
  const tag = String(companyTag || "").trim();
  if (tag) headers.set(INTERNAL_BRIEF_COMPANY_TAG_HEADER, tag);
  const encoded = encodeInternalBriefSalesmanScope(actor);
  if (encoded) headers.set(INTERNAL_BRIEF_SALESMAN_SCOPE_HEADER, encoded);
  headers.set(INTERNAL_BRIEF_SECRET_HEADER, secret);
  return new Request("http://briefing.internal" + path, { headers: headers });
}

function internalBriefCompanyTag(request: Request): string {
  return String(request.headers.get(INTERNAL_BRIEF_COMPANY_TAG_HEADER) || "").trim();
}

function allowedIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (let i = 0; i < value.length; i++) {
    const id = String(value[i] || "").trim();
    if (id) out.push(id);
  }
  return out;
}

function sessionAllowedTabs(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  return allowedIds(value);
}

function sessionAllowedProducts(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  return allowedIds(value);
}

function sessionProductsByTenant(value: unknown): Record<string, string[]> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const rec = value as Record<string, unknown>;
  const out: Record<string, string[]> = {};
  const keys = Object.keys(rec);
  for (let i = 0; i < keys.length; i++) {
    const id = String(keys[i] || "").trim();
    if (!id) continue;
    out[id] = allowedIds(rec[keys[i]]);
  }
  return out;
}

export async function resolveCompanyTag(request: Request): Promise<string | null> {
  if (isInternalBriefRequest(request)) {
    const companyTag = internalBriefCompanyTag(request);
    if (!companyTag) {
      throw new TenantAuthError(400, "Select a tenant");
    }
    return companyTag;
  }
  const tenant = await getSessionTenant(request);
  return tenant.tenantCompanyTag;
}

/**
 * Cached live-membership check for the JWT login tenant.
 * Masters / Demo / empty JWT tenant skip. Empty tenant is not a revoke.
 * Non-masters: login tenant must still be in the live list.
 * Returns live ids when the check ran; null when skipped.
 */
export async function assertLiveLoginTenantMembership(user: {
  userId?: unknown;
  isMaster?: unknown;
  forceDemo?: unknown;
  demoMode?: unknown;
  tenantId?: unknown;
}): Promise<string[] | null> {
  if (user.isMaster) return null;
  if (user.forceDemo || user.demoMode) return null;
  const tenantId = String(user.tenantId || "").trim();
  if (!tenantId) return null;
  const userId = String(user.userId || "").trim();
  if (!userId) {
    throw new TenantAuthError(401, "Unauthorized");
  }
  const scopeMod = await import("../tenant-scope");
  if (!scopeMod.hasTenantScopeMembershipLoaderForTests() && isLiveSessionUserTestHook()) {
    return null;
  }
  const liveMemberships = await scopeMod.listLiveMembershipTenants(userId);
  if (!liveMemberships.length) {
    throw new TenantAuthError(403, scopeMod.EMPTY_TENANT_SCOPE);
  }
  const ids: string[] = [];
  let loginInLive = false;
  for (let i = 0; i < liveMemberships.length; i++) {
    ids.push(liveMemberships[i].id);
    if (liveMemberships[i].id === tenantId) loginInLive = true;
  }
  if (!loginInLive) {
    throw new TenantAuthError(403, TENANT_NOT_IN_MEMBERSHIPS);
  }
  return ids;
}

/** Live user + login-tenant membership. Empty JWT tenant is a no-op (#456). */
export async function assertLiveSessionTenant(user?: {
  userId?: unknown;
  isMaster?: unknown;
  forceDemo?: unknown;
  demoMode?: unknown;
  tenantId?: unknown;
} | null): Promise<void> {
  let next = user;
  if (!next) {
    const session = await getAuthSession();
    next = session && session.user;
  }
  if (!next || !next.userId) return;
  await assertLiveSessionUser(String(next.userId));
  await assertLiveLoginTenantMembership(next);
}

/** JWT snapshot without combined-mode fail-closed. Converted routes use this + resolveTenantScope. */
export async function loadSessionTenant(): Promise<SessionTenant> {
  return runWithActiveTenantRequestCache(function () {
    return runWithLiveSessionUserRequestCache(function () {
      return loadSessionTenantInner();
    });
  });
}

async function loadSessionTenantInner(): Promise<SessionTenant> {
  const session = await readAuth();
  const user = session && session.user;
  if (!user || !user.userId) {
    throw new TenantAuthError(401, "Unauthorized");
  }
  await assertLiveSessionUser(String(user.userId));
  const tenantId = String(user.tenantId || "").trim();
  const tenantCompanyTag = String(user.tenantCompanyTag || "").trim();
  if (!tenantId || !tenantCompanyTag) {
    throw new TenantAuthError(403, "Select a tenant");
  }
  const { lookupActiveSessionTenant } = await import("./activeSessionTenant");
  const live = await lookupActiveSessionTenant(tenantId);
  if (!live) {
    throw new TenantAuthError(403, "Select a tenant");
  }
  const jwtAllowed = allowedIds(user.allowedTenantIds);
  if (!user.isMaster) {
    let ok = false;
    for (let i = 0; i < jwtAllowed.length; i++) {
      if (jwtAllowed[i] === tenantId) {
        ok = true;
        break;
      }
    }
    if (!ok) {
      throw new TenantAuthError(403, TENANT_NOT_IN_MEMBERSHIPS);
    }
  }
  let allowedTenantIds = jwtAllowed;
  const liveIds = await assertLiveLoginTenantMembership(user);
  if (liveIds) allowedTenantIds = liveIds;
  const tenant: SessionTenant = {
    userId: String(user.userId),
    username: String(user.username || ""),
    isMaster: !!user.isMaster,
    forceDemo: !!user.forceDemo,
    demoMode: !!user.demoMode,
    tenantId: tenantId,
    tenantCompanyTag: tenantCompanyTag,
    tenantName: String(user.tenantName || "").trim(),
    tenantSelection: String(user.tenantSelection || "").trim() || null,
    allowedTenantIds: allowedTenantIds,
    allowedTabs: sessionAllowedTabs(user.allowedTabs),
    allowedProducts: sessionAllowedProducts(user.allowedProducts),
    productsByTenant: sessionProductsByTenant(user.productsByTenant),
    userType: String(user.userType || "tenant_admin"),
    slsmanCodes: sessionSlsmanCodes(user.slsmanCodes),
    hasGlAccess: user.hasGlAccess !== false,
    salesmanScope: bindAndScope(
      {
        isMaster: !!user.isMaster,
        forceDemo: !!user.forceDemo,
        userType: String(user.userType || "tenant_admin"),
        slsmanCodes: sessionSlsmanCodes(user.slsmanCodes),
      },
      true
    ),
  };
  return tenant;
}

/**
 * Legacy single-tenant getter. Combined mode ('All my tenants') throws
 * 400 "Pick one tenant". Converted routes must call requireApiTenantScope.
 */
export async function getSessionTenant(request?: Request): Promise<SessionTenant> {
  return runWithActiveTenantRequestCache(function () {
    return getSessionTenantInner(request);
  });
}

async function getSessionTenantInner(request?: Request): Promise<SessionTenant> {
  const tenant = await loadSessionTenant();
  const scopeMod = await import("../tenant-scope");
  if (request) {
    await scopeMod.assertRequestTenantParams(tenant, request);
  }
  const combinedSafe = scopeMod.isCombinedSafeLegacyPath(request);
  if (scopeMod.shouldBlockLegacyCombined(tenant, request) && !combinedSafe) {
    throw new TenantAuthError(scopeMod.PICK_ONE_TENANT_STATUS, scopeMod.PICK_ONE_TENANT);
  }
  const requested = scopeMod.requestedTenantFromRequest(request);
  if (!requested && !request) return tenant;
  let scope = await scopeMod.resolveTenantScope(tenant, requested);
  if (request) {
    scope = await scopeMod.applyRequestSalesmanSelection(scope, request);
  }
  if (scope.mode === "combined") {
    if (!combinedSafe) {
      throw new TenantAuthError(scopeMod.PICK_ONE_TENANT_STATUS, scopeMod.PICK_ONE_TENANT);
    }
    return tenant;
  }
  return overlayTenantFromScope(tenant, scope);
}

export type ApiTenantOk = {
  ok: true;
  tenant: SessionTenant | null;
  companyTag: string | null;
  salesmanScope: SalesmanScope;
};

export async function sessionTenantAllowsProduct(tenant: SessionTenant, productId: string): Promise<boolean> {
  if (
    sessionAllowsMaster({ isMaster: tenant.isMaster }) ||
    sessionAllowsDemoProducts({
      isMaster: tenant.isMaster,
      forceDemo: !!tenant.forceDemo,
      username: tenant.username,
    })
  ) {
    return true;
  }
  const selection = String(tenant.tenantSelection || "").trim();
  const isAll = !selection || selection.toLowerCase() === ALL_TENANTS_SELECTION;
  if (isAll) {
    const map = tenant.productsByTenant;
    const hasMap = !!(map && Object.keys(map).length);
    if (hasMap) {
      const union = effectiveProductsForSelection({
        productsByTenant: map,
        selection: ALL_TENANTS_SELECTION,
        activeTenantId: tenant.tenantId,
        isMaster: tenant.isMaster,
        forceDemo: !!tenant.forceDemo,
        username: tenant.username,
      });
      for (let i = 0; i < union.length; i++) {
        if (union[i] === productId) return true;
      }
      return false;
    }
    return canAccessProduct(
      {
        isMaster: tenant.isMaster,
        forceDemo: !!tenant.forceDemo,
        username: tenant.username,
        allowedProducts: tenant.allowedProducts,
      },
      productId
    );
  }
  const fromClaim = productIdsForTenantClaim(tenant.productsByTenant, tenant.tenantId);
  const ids = fromClaim != null ? fromClaim : await loadAllowedProductIds(tenant.tenantId);
  for (let i = 0; i < ids.length; i++) {
    if (ids[i] === productId) return true;
  }
  return false;
}

export async function requireApiTenant(request: Request): Promise<
  ApiTenantOk | { ok: false; response: NextResponse }
> {
  return runWithActiveTenantRequestCache(function () {
    return requireApiTenantInner(request);
  });
}

async function requireApiTenantInner(request: Request): Promise<
  ApiTenantOk | { ok: false; response: NextResponse }
> {
  const peeked = peekBoundTenantScopeForRequest(request);
  if (peeked) {
    if (peeked.scope.mode === "combined") {
      return { ok: false, response: NextResponse.json({ error: PICK_ONE_TENANT }, { status: PICK_ONE_TENANT_STATUS }) };
    }
    try {
      const scopeMod = await import("../tenant-scope");
      const scope = await scopeMod.applyRequestSalesmanSelection(
        peeked.scope as import("../tenant-scope").TenantScope,
        request
      );
      const primary = scope.primary;
      const companyTag = String((primary && primary.tag) || "").trim();
      if (!companyTag) {
        return { ok: false, response: NextResponse.json({ error: "Select a tenant" }, { status: 403 }) };
      }
      if (!peeked.tenant) {
        if (isInternalBriefRequest(request)) {
          const applied = applyInternalBriefActorOrDeny(request);
          if (!applied.ok) {
            return { ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
          }
          return { ok: true, tenant: null, companyTag: companyTag, salesmanScope: applied.salesmanScope };
        }
        return {
          ok: true,
          tenant: null,
          companyTag: companyTag,
          salesmanScope: scopeMod.querySalesmanScope(scope),
        };
      }
      const tenant = overlayTenantFromScope(peeked.tenant, scope);
      return { ok: true, tenant: tenant, companyTag: companyTag, salesmanScope: tenant.salesmanScope };
    } catch (e) {
      if (e instanceof TenantAuthError) {
        return { ok: false, response: NextResponse.json({ error: e.message }, { status: e.status }) };
      }
      throw e;
    }
  }
  if (isInternalBriefRequest(request)) {
    const companyTag = internalBriefCompanyTag(request);
    if (!companyTag) {
      return { ok: false, response: NextResponse.json({ error: "Select a tenant" }, { status: 400 }) };
    }
    const actor = readInternalBriefActor(request);
    if (!actor) {
      bindAndScope(null, true);
      return { ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
    }
    const salesmanScope = bindAndScope(actorBindUser(actor), true);
    return { ok: true, tenant: null, companyTag: companyTag, salesmanScope: salesmanScope };
  }
  try {
    const tenant = await getSessionTenant(request);
    const companyTag = String(tenant.tenantCompanyTag || "").trim();
    if (!companyTag) {
      return { ok: false, response: NextResponse.json({ error: "Select a tenant" }, { status: 403 }) };
    }
    let productPath = "";
    try {
      productPath = new URL(request.url).pathname;
    } catch {
      productPath = "";
    }
    const productId = productPath ? gatedProductIdForPath(productPath) : null;
    if (productId && !(await sessionTenantAllowsProduct(tenant, productId))) {
      return { ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
    }
    return { ok: true, tenant: tenant, companyTag: companyTag, salesmanScope: tenant.salesmanScope };
  } catch (e) {
    if (e instanceof TenantAuthError) {
      return { ok: false, response: NextResponse.json({ error: e.message }, { status: e.status }) };
    }
    throw e;
  }
}

export async function requireApiTenantTab(
  request: Request,
  tabId: string
): Promise<ApiTenantOk | { ok: false; response: NextResponse }> {
  const scoped = await requireApiTenant(request);
  if (!scoped.ok) return scoped;
  if (!scoped.tenant) return scoped;
  if (!canAccessTab({ isMaster: scoped.tenant.isMaster, allowedTabs: scoped.tenant.allowedTabs }, tabId)) {
    return { ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return scoped;
}

/** Session tenant UUID required (settings/test). Internal brief requests are not allowed. */
export async function requireApiSessionTenant(request?: Request): Promise<
  { ok: true; tenant: SessionTenant } | { ok: false; response: NextResponse }
> {
  return runWithActiveTenantRequestCache(function () {
    return requireApiSessionTenantInner(request);
  });
}

async function requireApiSessionTenantInner(request?: Request): Promise<
  { ok: true; tenant: SessionTenant } | { ok: false; response: NextResponse }
> {
  try {
    const tenant = await getSessionTenant(request);
    return { ok: true, tenant: tenant };
  } catch (e) {
    if (e instanceof TenantAuthError) {
      const status = e.message === "Select a tenant" ? 400 : e.status;
      return { ok: false, response: NextResponse.json({ error: e.message }, { status: status }) };
    }
    throw e;
  }
}

/**
 * Per-user chrome (nav defaults, theme, freshness). Combined is OK — uses the
 * JWT home/active tenant as the storage key. Master with no tenant is OK
 * (tenant is null); data routes that need NTE still use requireApiTenantScope.
 */
export async function requireApiSessionUser(request?: Request): Promise<
  | { ok: true; tenant: SessionTenant | null; userId: string; username: string; isMaster: boolean }
  | { ok: false; response: NextResponse }
> {
  return runWithActiveTenantRequestCache(function () {
    return requireApiSessionUserInner(request);
  });
}

async function requireApiSessionUserInner(request?: Request): Promise<
  | { ok: true; tenant: SessionTenant | null; userId: string; username: string; isMaster: boolean }
  | { ok: false; response: NextResponse }
> {
  const session = await readAuth();
  const user = session && session.user;
  if (!user || !user.userId) {
    return { ok: false, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  const userId = String(user.userId);
  const username = String(user.username || "");
  const isMaster = !!user.isMaster;
  const tenantId = String(user.tenantId || "").trim();
  const tenantCompanyTag = String(user.tenantCompanyTag || "").trim();
  if (!tenantId || !tenantCompanyTag) {
    if (!isMaster) {
      return { ok: false, response: NextResponse.json({ error: "Select a tenant" }, { status: 403 }) };
    }
    return { ok: true, tenant: null, userId: userId, username: username, isMaster: true };
  }
  try {
    const tenant = await loadSessionTenant();
    if (request) {
      const scopeMod = await import("../tenant-scope");
      await scopeMod.assertRequestTenantParams(tenant, request);
    }
    return {
      ok: true,
      tenant: tenant,
      userId: tenant.userId,
      username: tenant.username,
      isMaster: tenant.isMaster,
    };
  } catch (e) {
    if (e instanceof TenantAuthError) {
      if (isMaster && e.message === "Select a tenant") {
        return { ok: true, tenant: null, userId: userId, username: username, isMaster: true };
      }
      return { ok: false, response: NextResponse.json({ error: e.message }, { status: e.status }) };
    }
    throw e;
  }
}

export async function requireApiSessionTab(
  tabId: string,
  request?: Request
): Promise<{ ok: true; tenant: SessionTenant } | { ok: false; response: NextResponse }> {
  const scoped = await requireApiSessionTenant(request);
  if (!scoped.ok) return scoped;
  if (
    !canAccessTab(
      { isMaster: scoped.tenant.isMaster, allowedTabs: scoped.tenant.allowedTabs },
      tabId
    )
  ) {
    return { ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return scoped;
}

/** Morning Brief test-send / recipient edits: salesman-restricted sessions get 403. */
export function restrictedSalesmanResponse(tenant: Pick<SessionTenant, "salesmanScope">): NextResponse | null {
  if (tenant.salesmanScope.mode === "forced") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  return null;
}

async function liveSessionUserOrResponse(
  userId: string
): Promise<{ ok: true } | { ok: false; response: NextResponse }> {
  try {
    await assertLiveSessionUser(userId);
    return { ok: true };
  } catch (e) {
    if (e instanceof TenantAuthError) {
      return { ok: false, response: NextResponse.json({ error: e.message }, { status: e.status }) };
    }
    throw e;
  }
}

/**
 * Master-only gate that does not require an active tenant.
 * User Master (and similar admin APIs) must work before select-tenant.
 */
export async function requireMasterSession(): Promise<
  { ok: true; userId: string; username: string } | { ok: false; response: NextResponse }
> {
  const session = await readAuth();
  const user = session && session.user;
  if (!user || !user.userId) {
    return { ok: false, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  const live = await liveSessionUserOrResponse(String(user.userId));
  if (!live.ok) return live;
  if (!user.isMaster) {
    return { ok: false, response: NextResponse.json({ error: "Master only" }, { status: 403 }) };
  }
  return { ok: true, userId: user.userId, username: String(user.username || "") };
}

export async function requireMasterAdmin(): Promise<
  { ok: true; userId: string; username: string; tenant: SessionTenant | null } | { ok: false; response: NextResponse }
> {
  return runWithActiveTenantRequestCache(function () {
    return requireMasterAdminInner();
  });
}

async function requireMasterAdminInner(): Promise<
  { ok: true; userId: string; username: string; tenant: SessionTenant | null } | { ok: false; response: NextResponse }
> {
  const gated = await requireMasterSession();
  if (!gated.ok) return gated;
  const session = await readAuth();
  const user = session && session.user;
  const tenantId = String((user && user.tenantId) || "").trim();
  const tenantCompanyTag = String((user && user.tenantCompanyTag) || "").trim();
  if (!tenantId || !tenantCompanyTag) {
    return { ok: true, userId: gated.userId, username: gated.username, tenant: null };
  }
  try {
    const tenant = await loadSessionTenant();
    return { ok: true, userId: gated.userId, username: gated.username, tenant: tenant };
  } catch (e) {
    if (e instanceof TenantAuthError && e.message === "Select a tenant") {
      return { ok: true, userId: gated.userId, username: gated.username, tenant: null };
    }
    if (e instanceof TenantAuthError) {
      return { ok: false, response: NextResponse.json({ error: e.message }, { status: e.status }) };
    }
    throw e;
  }
}

/**
 * Product entitlement gate. Master always passes.
 * Use for CRM / Collections APIs that previously called requireMasterSession().
 */
export async function requireProductSession(
  productId: ProductAccessId
): Promise<
  | { ok: true; userId: string; username: string; name: string; isMaster: boolean }
  | { ok: false; response: NextResponse }
> {
  const session = await readAuth();
  const user = session && session.user;
  if (!user || !user.userId) {
    return { ok: false, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  const live = await liveSessionUserOrResponse(String(user.userId));
  if (!live.ok) return live;
  try {
    await assertLiveLoginTenantMembership(user);
  } catch (e) {
    if (e instanceof TenantAuthError) {
      return { ok: false, response: NextResponse.json({ error: e.message }, { status: e.status }) };
    }
    throw e;
  }
  const access = {
    isMaster: !!user.isMaster,
    forceDemo: !!user.forceDemo,
    username: String(user.username || ""),
    allowedProducts: sessionAllowedProducts(user.allowedProducts),
  };
  if (!canAccessProduct(access, productId)) {
    return { ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return {
    ok: true,
    userId: user.userId,
    username: String(user.username || ""),
    name: String(user.name || "").trim(),
    isMaster: !!user.isMaster,
  };
}

/** nte_* tenant_id stores company_tag text (e.g. 'yb'), not tenants.id uuid. */
export function nteCompanyTagSql(alias: string, paramSql: string) {
  // TODO(v2): later IN (selected company tags) for combined reporting. Do not implement IN lists in v1.
  return "TRIM(" + alias + ".tenant_id::text) = " + paramSql;
}

/** Tables that store a real uuid tenant_id use tenants.id. */
export function uuidTenantSql(alias: string, paramSql: string) {
  // TODO(v2): later IN (selected tenant ids) for combined reporting. Do not implement IN lists in v1.
  return alias + ".tenant_id = " + paramSql + "::uuid";
}
