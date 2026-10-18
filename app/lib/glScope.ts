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
  nteTenantInSql,
  requireApiTenantScope,
  requireSingleTenantScope,
  uuidTenantInSql,
  type TenantScope,
} from "./tenant-scope";
import { TenantAuthError, type SessionTenant } from "./auth/sessionTenant";
import { tenantDisplayLabel } from "./auth/tenantFilter";
import { GL_ALIGN_BANNER } from "./glCopy";
import { ALL_TENANTS_LABEL } from "./tenantScopeConstants";

export { GL_ALIGN_BANNER, GL_INSUFFICIENT_DATA } from "./glCopy";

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

export async function requireGlRead(
  request: Request
): Promise<
  { ok: true; scope: TenantScope; load: GlLoadScope; tenant: SessionTenant | null } | { ok: false; response: NextResponse }
> {
  const scoped = await requireApiTenantScope(request);
  if (!scoped.ok) return scoped;
  return { ok: true, scope: scoped.scope, load: glLoadScopeFrom(scoped.scope), tenant: scoped.tenant };
}

export async function requireGlWrite(
  request: Request
): Promise<
  { ok: true; scope: TenantScope; load: GlLoadScope; tenant: SessionTenant | null } | { ok: false; response: NextResponse }
> {
  const scoped = await requireApiTenantScope(request);
  if (!scoped.ok) return scoped;
  const single = requireSingleTenantScope(scoped.scope);
  if (!single.ok) return single;
  return { ok: true, scope: scoped.scope, load: glLoadScopeFrom(scoped.scope), tenant: scoped.tenant };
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
