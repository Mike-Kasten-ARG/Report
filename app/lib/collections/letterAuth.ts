import { NextResponse } from "next/server";
import {
  requireMasterSession,
  requireProductSession,
  type SessionTenant,
} from "../auth/sessionTenant";
import {
  requireApiTenantScope,
  requireExplicitTenantForWrite,
  requireSingleTenantScope,
  type TenantScope,
} from "../tenant-scope";

/** Letter type catalog writes stay master-only (global templates). */
export async function requireCollectionsMaster(): Promise<
  { ok: true; userId: string; username: string } | { ok: false; response: NextResponse }
> {
  return requireMasterSession();
}

export type CollectionsTenantScopeOk = {
  ok: true;
  userId: string;
  username: string;
  tenant: SessionTenant | null;
  scope: TenantScope;
  companyTag: string;
};

/**
 * Collections product + TenantScope. Combined reads are allowed.
 * Middleware + requireProductSession enforce tenant_product_access (master always allowed).
 */
export async function requireCollectionsTenantScope(request: Request): Promise<
  CollectionsTenantScopeOk | { ok: false; response: NextResponse }
> {
  const gated = await requireProductSession("collections");
  if (!gated.ok) return gated;
  const scoped = await requireApiTenantScope(request);
  if (!scoped.ok) return scoped;
  return {
    ok: true,
    userId: gated.userId,
    username: gated.username,
    tenant: scoped.tenant,
    scope: scoped.scope,
    companyTag: scoped.scope.primary.tag,
  };
}

/**
 * Collections writes stay single-tenant. Combined → 400 Pick one tenant.
 * Assign/PDF need company_tag to look up open AR invoices.
 */
export async function requireCollectionsTenant(request: Request): Promise<
  | { ok: true; userId: string; username: string; tenant: SessionTenant; companyTag: string; scope: TenantScope }
  | { ok: false; response: NextResponse }
> {
  const scoped = await requireCollectionsTenantScope(request);
  if (!scoped.ok) return scoped;
  const picked = requireExplicitTenantForWrite(scoped.tenant, request);
  if (!picked.ok) return picked;
  const single = requireSingleTenantScope(scoped.scope);
  if (!single.ok) return single;
  const tenant = scoped.tenant
    ? {
        ...scoped.tenant,
        tenantId: scoped.scope.primary.id,
        tenantCompanyTag: scoped.scope.primary.tag,
        tenantName: scoped.scope.primary.name,
      }
    : null;
  if (!tenant) {
    return { ok: false, response: NextResponse.json({ error: "Select a tenant" }, { status: 403 }) };
  }
  return {
    ok: true,
    userId: scoped.userId,
    username: scoped.username,
    tenant: tenant,
    companyTag: scoped.scope.primary.tag,
    scope: scoped.scope,
  };
}
