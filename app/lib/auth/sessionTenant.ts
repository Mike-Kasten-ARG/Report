import { NextResponse } from "next/server";
import { auth } from "../../../auth";

export type SessionTenant = {
  userId: string;
  username: string;
  isMaster: boolean;
  tenantId: string;
  tenantCompanyTag: string;
  tenantName: string;
  // TODO(v2): later IN (selected ids/tags) for combined reporting. Do not implement IN lists in v1.
  allowedTenantIds: string[];
};

export class TenantAuthError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = "TenantAuthError";
  }
}

export const INTERNAL_BRIEF_COMPANY_TAG_HEADER = "x-mcubed-company-tag";

export function isInternalBriefRequest(request: Request) {
  try {
    return new URL(request.url).hostname === "briefing.internal";
  } catch {
    return false;
  }
}

export function internalBriefRequest(request: Request, path: string, companyTag: string) {
  const headers = new Headers(request.headers);
  const tag = String(companyTag || "").trim();
  if (tag) headers.set(INTERNAL_BRIEF_COMPANY_TAG_HEADER, tag);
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
  const session = await auth();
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
  return {
    userId: user.userId,
    username: user.username,
    isMaster: !!user.isMaster,
    tenantId: tenantId,
    tenantCompanyTag: tenantCompanyTag,
    tenantName: String(user.tenantName || "").trim(),
    allowedTenantIds: allowedIds(user.allowedTenantIds),
  };
}

export async function requireApiTenant(request: Request): Promise<
  | { ok: true; tenant: SessionTenant | null; companyTag: string | null }
  | { ok: false; response: NextResponse }
> {
  if (isInternalBriefRequest(request)) {
    const companyTag = internalBriefCompanyTag(request);
    if (!companyTag) {
      return { ok: false, response: NextResponse.json({ error: "Select a tenant" }, { status: 400 }) };
    }
    return { ok: true, tenant: null, companyTag: companyTag };
  }
  try {
    const tenant = await getSessionTenant();
    return { ok: true, tenant: tenant, companyTag: tenant.tenantCompanyTag };
  } catch (e) {
    if (e instanceof TenantAuthError) {
      return { ok: false, response: NextResponse.json({ error: e.message }, { status: e.status }) };
    }
    throw e;
  }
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

export async function requireMasterAdmin(): Promise<
  { ok: true; tenant: SessionTenant } | { ok: false; response: NextResponse }
> {
  try {
    const session = await auth();
    const user = session && session.user;
    if (!user || !user.userId) {
      throw new TenantAuthError(401, "Unauthorized");
    }
    if (!user.isMaster) {
      throw new TenantAuthError(403, "Master only");
    }
    const tenantId = String(user.tenantId || "").trim();
    const tenantCompanyTag = String(user.tenantCompanyTag || "").trim();
    if (!tenantId || !tenantCompanyTag) {
      throw new TenantAuthError(403, "Select a tenant");
    }
    return {
      ok: true,
      tenant: {
        userId: user.userId,
        username: user.username,
        isMaster: true,
        tenantId: tenantId,
        tenantCompanyTag: tenantCompanyTag,
        tenantName: String(user.tenantName || "").trim(),
        allowedTenantIds: allowedIds(user.allowedTenantIds),
      },
    };
  } catch (e) {
    if (e instanceof TenantAuthError) {
      return { ok: false, response: NextResponse.json({ error: e.message }, { status: e.status }) };
    }
    throw e;
  }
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
