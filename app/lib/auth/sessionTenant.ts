import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { canAccessProduct, masterProductIds, type ProductAccessId } from "./productAccess";
import { gatedProductIdForPath } from "../products";
import { canAccessTab } from "../nav/tabs";
import {
  resolveRequestSalesmanScope,
  salesmanScopeFromSession,
  type SalesmanScope,
} from "./salesmanFilter";
import { bindRequestSalesmanScope } from "./salesmanRequestScope";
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
  tenantId: string;
  tenantCompanyTag: string;
  tenantName: string;
  // TODO(v2): later IN (selected ids/tags) for combined reporting. Do not implement IN lists in v1.
  allowedTenantIds: string[];
  allowedTabs: string[] | null;
  allowedProducts: string[] | null;
  userType: string;
  slsmanCodes: string[];
  salesmanScope: SalesmanScope;
};

function sessionSlsmanCodes(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return allowedIds(value);
}

export class TenantAuthError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = "TenantAuthError";
  }
}

export const INTERNAL_BRIEF_COMPANY_TAG_HEADER = "x-mcubed-company-tag";
export const INTERNAL_BRIEF_SECRET_HEADER = "x-mcubed-internal-secret";
export const BRIEFING_INTERNAL_SECRET_MISSING = "BRIEFING_INTERNAL_SECRET not configured";

function briefingInternalSecretFromEnv(): string {
  return String(process.env.BRIEFING_INTERNAL_SECRET || "").trim();
}

export function requireBriefingInternalSecret(): string {
  const secret = briefingInternalSecretFromEnv();
  if (!secret) {
    throw new Error(BRIEFING_INTERNAL_SECRET_MISSING);
  }
  return secret;
}

/** Route-level fail-closed: 500 JSON before any briefing work/sends. */
export function briefingInternalSecretMissingResponse(): NextResponse | null {
  try {
    requireBriefingInternalSecret();
    return null;
  } catch {
    return NextResponse.json({ error: BRIEFING_INTERNAL_SECRET_MISSING }, { status: 500 });
  }
}

function timingSafeStringEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) {
    timingSafeEqual(a, a);
    return false;
  }
  return timingSafeEqual(a, b);
}

function internalBriefSecretAuthorized(request: Request): boolean {
  const expected = briefingInternalSecretFromEnv();
  if (!expected) return false;
  const provided = String(request.headers.get(INTERNAL_BRIEF_SECRET_HEADER) || "").trim();
  if (!provided) return false;
  return timingSafeStringEqual(provided, expected);
}

/** Drop a client-supplied secret so forwarded headers cannot smuggle the override. */
export function headersWithoutInternalBriefSecret(headers: Headers): Headers {
  const next = new Headers(headers);
  next.delete(INTERNAL_BRIEF_SECRET_HEADER);
  return next;
}

type AuthUser = {
  userId?: string;
  username?: unknown;
  name?: unknown;
  isMaster?: unknown;
  forceDemo?: unknown;
  tenantId?: unknown;
  tenantCompanyTag?: unknown;
  tenantName?: unknown;
  allowedTenantIds?: unknown;
  allowedTabs?: unknown;
  allowedProducts?: unknown;
  userType?: unknown;
  slsmanCodes?: unknown;
};
type AuthSession = { user?: AuthUser } | null;
type AuthReader = () => Promise<AuthSession>;

let authReaderForTests: AuthReader | null = null;

/** Test hook so regression tests can call the real getSessionTenant without NextAuth. */
export function setSessionAuthForTests(reader: AuthReader | null) {
  authReaderForTests = reader;
}

async function readAuth(): Promise<AuthSession> {
  if (authReaderForTests) return authReaderForTests();
  const { auth } = await import("../../../auth");
  const session = await auth();
  return session as AuthSession;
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

export function internalBriefRequest(request: Request, path: string, companyTag: string) {
  const secret = requireBriefingInternalSecret();
  const headers = headersWithoutInternalBriefSecret(request.headers);
  const tag = String(companyTag || "").trim();
  if (tag) headers.set(INTERNAL_BRIEF_COMPANY_TAG_HEADER, tag);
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

export async function resolveCompanyTag(request: Request): Promise<string | null> {
  if (isInternalBriefRequest(request)) {
    const companyTag = internalBriefCompanyTag(request);
    if (!companyTag) {
      throw new TenantAuthError(400, "Select a tenant");
    }
    return companyTag;
  }
  const tenant = await getSessionTenant();
  return tenant.tenantCompanyTag;
}

export async function getSessionTenant(): Promise<SessionTenant> {
  const session = await readAuth();
  const user = session && session.user;
  if (!user || !user.userId) {
    throw new TenantAuthError(401, "Unauthorized");
  }
  const tenantId = String(user.tenantId || "").trim();
  const tenantCompanyTag = String(user.tenantCompanyTag || "").trim();
  if (!tenantId || !tenantCompanyTag) {
    throw new TenantAuthError(403, "Select a tenant");
  }
  if (!user.isMaster) {
    const allowed = allowedIds(user.allowedTenantIds);
    let ok = false;
    for (let i = 0; i < allowed.length; i++) {
      if (allowed[i] === tenantId) {
        ok = true;
        break;
      }
    }
    if (!ok) {
      throw new TenantAuthError(403, "Tenant is not in your memberships");
    }
  }
  const tenant: SessionTenant = {
    userId: String(user.userId),
    username: String(user.username || ""),
    isMaster: !!user.isMaster,
    forceDemo: !!user.forceDemo,
    tenantId: tenantId,
    tenantCompanyTag: tenantCompanyTag,
    tenantName: String(user.tenantName || "").trim(),
    allowedTenantIds: allowedIds(user.allowedTenantIds),
    allowedTabs: sessionAllowedTabs(user.allowedTabs),
    allowedProducts: sessionAllowedProducts(user.allowedProducts),
    userType: String(user.userType || "tenant_admin"),
    slsmanCodes: sessionSlsmanCodes(user.slsmanCodes),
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

export type ApiTenantOk = {
  ok: true;
  tenant: SessionTenant | null;
  companyTag: string | null;
  salesmanScope: SalesmanScope;
};

export async function requireApiTenant(request: Request): Promise<
  ApiTenantOk | { ok: false; response: NextResponse }
> {
  if (isInternalBriefRequest(request)) {
    const companyTag = internalBriefCompanyTag(request);
    if (!companyTag) {
      return { ok: false, response: NextResponse.json({ error: "Select a tenant" }, { status: 400 }) };
    }
    const salesmanScope = bindAndScope({ isMaster: true }, false);
    return { ok: true, tenant: null, companyTag: companyTag, salesmanScope: salesmanScope };
  }
  try {
    const tenant = await getSessionTenant();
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
    if (
      productId &&
      !canAccessProduct(
        {
          isMaster: tenant.isMaster,
          forceDemo: !!tenant.forceDemo,
          username: tenant.username,
          allowedProducts: tenant.allowedProducts,
        },
        productId
      )
    ) {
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
export async function requireApiSessionTenant(): Promise<
  { ok: true; tenant: SessionTenant } | { ok: false; response: NextResponse }
> {
  try {
    const tenant = await getSessionTenant();
    return { ok: true, tenant: tenant };
  } catch (e) {
    if (e instanceof TenantAuthError) {
      const status = e.message === "Select a tenant" ? 400 : e.status;
      return { ok: false, response: NextResponse.json({ error: e.message }, { status: status }) };
    }
    throw e;
  }
}

export async function requireApiSessionTab(
  tabId: string
): Promise<{ ok: true; tenant: SessionTenant } | { ok: false; response: NextResponse }> {
  const scoped = await requireApiSessionTenant();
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
  if (!user.isMaster) {
    return { ok: false, response: NextResponse.json({ error: "Master only" }, { status: 403 }) };
  }
  return { ok: true, userId: user.userId, username: String(user.username || "") };
}

export async function requireMasterAdmin(): Promise<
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
  return {
    ok: true,
    userId: gated.userId,
    username: gated.username,
    tenant: {
      userId: gated.userId,
      username: gated.username,
      isMaster: true,
      forceDemo: !!(user && user.forceDemo),
      tenantId: tenantId,
      tenantCompanyTag: tenantCompanyTag,
      tenantName: String((user && user.tenantName) || "").trim(),
      allowedTenantIds: allowedIds(user && user.allowedTenantIds),
      allowedTabs: sessionAllowedTabs(user && user.allowedTabs),
      allowedProducts: masterProductIds(),
      userType: "tenant_admin",
      slsmanCodes: [],
      salesmanScope: salesmanScopeFromSession({ isMaster: true }),
    },
  };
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
