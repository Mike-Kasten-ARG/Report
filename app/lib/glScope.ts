/**
 * UC8 Wave 3 GL tenant-scope helpers.
 *
 * Combined GL is always shown: statements / budgets / ratios sum by account
 * number as-is. Ratios are recomputed from combined sums. Cache keys use
 * scope.cacheKey only. Writes still require a single tenant.
 */

import { NextResponse } from "next/server";
import {
  EMPTY_TENANT_SCOPE,
  buildTenantScope,
  nteTenantInSql,
  requireApiTenantScope,
  requireSingleTenantScope,
  uuidTenantInSql,
  type TenantRef,
  type TenantScope,
} from "./tenant-scope";
import { TenantAuthError, type SessionTenant } from "./auth/sessionTenant";
import { tenantDisplayLabel } from "./auth/tenantFilter";
import {
  GL_FORBIDDEN,
  glAllowedTenants,
  hasGlAccessFromSalesmanByTenant,
} from "./glAccess";
import { GL_ALIGN_BANNER } from "./glCopy";
import { ALL_TENANTS_LABEL } from "./tenantScopeConstants";

export { GL_ALIGN_BANNER, GL_INSUFFICIENT_DATA, GL_MISSING_BUDGET_BANNER, missingBudgetBanner } from "./glCopy";
export {
  GL_FORBIDDEN,
  glAllowedTenants,
  hasGlAccessFromSalesmanByTenant,
  isGlRestricted,
} from "./glAccess";

export type GlLoadScope = {
  tenantTags: string[];
  tenantIds: string[];
  cacheKey: string;
  mode: "combined" | "single";
  primaryId: string;
  primaryTag: string;
};

export function glLoadScopeFrom(scope: TenantScope): GlLoadScope {
  const tags = requireGlTenantTags(scope);
  const ids = scope.tenantIds && scope.tenantIds.length ? scope.tenantIds.slice() : [];
  if (!ids.length) {
    throw new TenantAuthError(403, EMPTY_TENANT_SCOPE);
  }
  return {
    tenantTags: tags,
    tenantIds: ids,
    cacheKey: scope.cacheKey,
    mode: scope.mode,
    primaryId: scope.primary.id,
    primaryTag: scope.primary.tag,
  };
}

/** Budget actuals always load the header's tenant, never the combined membership. */
export function glLoadScopeForBudget(
  scope: GlLoadScope,
  budget: { tenantId?: string | null; scope?: { company?: string | null } | null }
): GlLoadScope {
  const ownerId = String(budget && budget.tenantId ? budget.tenantId : "").trim();
  const company = String(budget && budget.scope && budget.scope.company ? budget.scope.company : "").trim();
  let id = ownerId;
  let tag = "";
  if (ownerId) {
    const wanted = ownerId.toLowerCase();
    for (let i = 0; i < scope.tenantIds.length; i++) {
      if (String(scope.tenantIds[i] || "").trim().toLowerCase() === wanted) {
        id = scope.tenantIds[i];
        tag = String(scope.tenantTags[i] || "").trim();
        break;
      }
    }
  }
  if (!tag && company) {
    const wanted = company.toLowerCase();
    for (let i = 0; i < scope.tenantTags.length; i++) {
      if (String(scope.tenantTags[i] || "").trim().toLowerCase() === wanted) {
        tag = String(scope.tenantTags[i] || "").trim();
        if (!id) id = String(scope.tenantIds[i] || "").trim();
        break;
      }
    }
  }
  if (!tag) tag = company || scope.primaryTag;
  if (!id) id = scope.primaryId;
  return {
    tenantTags: [tag],
    tenantIds: [id],
    cacheKey: ["budget-actuals", id, tag].join(":"),
    mode: "single",
    primaryId: id,
    primaryTag: tag,
  };
}

export function requireGlTenantTags(scope: { tenantTags?: string[] | null } | null | undefined): string[] {
  const tags = scope && Array.isArray(scope.tenantTags) ? scope.tenantTags.filter(Boolean) : [];
  if (!tags.length) {
    throw new TenantAuthError(403, EMPTY_TENANT_SCOPE);
  }
  nteTenantInSql("b", "${scope.tenantTags}");
  return tags;
}

export function requireGlTenantIds(scope: { tenantIds?: string[] | null } | null | undefined): string[] {
  const ids = scope && Array.isArray(scope.tenantIds) ? scope.tenantIds.filter(Boolean) : [];
  if (!ids.length) {
    throw new TenantAuthError(403, EMPTY_TENANT_SCOPE);
  }
  uuidTenantInSql("b", "${scope.tenantIds}");
  return ids;
}

export function glAlignPayload(aligned: boolean): { glsAlign: boolean; glAlignBanner: string | null } {
  return {
    glsAlign: aligned,
    glAlignBanner: aligned ? null : GL_ALIGN_BANNER,
  };
}

export function withGlAlign<T extends object>(
  body: T,
  aligned: boolean
): T & { glsAlign: boolean; glAlignBanner: string | null } {
  return Object.assign({}, body, glAlignPayload(aligned));
}

export function glForbiddenResponse(): NextResponse {
  return NextResponse.json({ error: GL_FORBIDDEN }, { status: 403 });
}

export function scopeHasGlAccess(scope: TenantScope | null | undefined): boolean {
  if (!scope || !scope.tenants || !scope.tenants.length) return false;
  return hasGlAccessFromSalesmanByTenant(scope.tenantTags, scope.salesmanByTenant);
}

/** Tenants the actor may load GL for. Restricted salesman tenants are dropped. */
export function glAllowedTenantsFromScope(scope: TenantScope): TenantRef[] {
  return glAllowedTenants(scope.tenants, scope.salesmanByTenant);
}

/**
 * Combined: drop salesman-restricted tenants. 403 when none remain.
 * Single CPG-only (restricted) → null. Mixed CPG salesman + BF admin → BF only.
 */
export function applyGlTenantGate(scope: TenantScope): TenantScope | null {
  const allowed = glAllowedTenantsFromScope(scope);
  if (!allowed.length) return null;
  if (allowed.length === scope.tenants.length) return scope;
  const salesmanByTenant: Record<string, string[] | null> = {};
  for (let i = 0; i < allowed.length; i++) salesmanByTenant[allowed[i].tag] = null;
  return buildTenantScope({
    tenants: allowed,
    salesmanByTenant: salesmanByTenant,
    demo: scope.demo,
    mode: allowed.length > 1 ? "combined" : "single",
  });
}

/** GL never splits by salesman. Drop the sidebar param so a selection cannot look like a lock. */
export function stripSalesmanQuery(request: Request): Request {
  try {
    const url = new URL(request.url);
    if (!url.searchParams.has("salesman")) return request;
    url.searchParams.delete("salesman");
    return new Request(url.toString(), request);
  } catch {
    return request;
  }
}

export async function requireGlRead(
  request: Request
): Promise<
  { ok: true; scope: TenantScope; load: GlLoadScope; tenant: SessionTenant | null } | { ok: false; response: NextResponse }
> {
  // Own restriction only: ignore an Ask peek already narrowed by ?salesman=.
  const scoped = await requireApiTenantScope(stripSalesmanQuery(request), { ignorePeek: true });
  if (!scoped.ok) return scoped;
  const gated = applyGlTenantGate(scoped.scope);
  if (!gated) return { ok: false, response: glForbiddenResponse() };
  return { ok: true, scope: gated, load: glLoadScopeFrom(gated), tenant: scoped.tenant };
}

export async function requireGlWrite(
  request: Request
): Promise<
  { ok: true; scope: TenantScope; load: GlLoadScope; tenant: SessionTenant | null } | { ok: false; response: NextResponse }
> {
  const scoped = await requireApiTenantScope(stripSalesmanQuery(request), { ignorePeek: true });
  if (!scoped.ok) return scoped;
  const single = requireSingleTenantScope(scoped.scope);
  if (!single.ok) return single;
  const gated = applyGlTenantGate(scoped.scope);
  if (!gated) return { ok: false, response: glForbiddenResponse() };
  return { ok: true, scope: gated, load: glLoadScopeFrom(gated), tenant: scoped.tenant };
}

export function glWriteIdentity(scoped: { load: GlLoadScope; tenant: SessionTenant | null }) {
  return {
    tenantId: scoped.load.primaryId,
    companyTag: scoped.load.primaryTag,
    tenantName: (scoped.tenant && scoped.tenant.tenantName) || scoped.load.primaryTag,
  };
}

/** Saved-for / budgets company chip: active tenant, or the combined label — never an arbitrary member. */
export function glScopeCustomer(scope: TenantScope): {
  tenantId: string;
  name: string;
  companyTag: string;
  displayLabel: string;
} {
  if (!scope || !scope.tenants || !scope.tenants.length) {
    return { tenantId: "", name: "", companyTag: "", displayLabel: "" };
  }
  if (scope.mode === "combined" || scope.tenants.length > 1) {
    return {
      tenantId: "",
      name: ALL_TENANTS_LABEL,
      companyTag: "",
      displayLabel: ALL_TENANTS_LABEL,
    };
  }
  const primary = scope.primary;
  return {
    tenantId: primary.id,
    name: primary.name,
    companyTag: primary.tag,
    displayLabel: tenantDisplayLabel({ name: primary.name, companyTag: primary.tag }),
  };
}

export function fiscalYearTokens(year: number | null | undefined): string[] {
  if (year == null || !Number.isFinite(year) || year <= 0) return [];
  const full = String(Math.trunc(year));
  const yy = full.slice(-2);
  if (full === yy) return [full];
  return [full, yy];
}
