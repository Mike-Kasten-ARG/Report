import { NextResponse } from "next/server";
import { requireApiSessionTenant, type SessionTenant } from "../auth/sessionTenant";
import { ASK_MIKE_TAB_ID, canAccessTab } from "../nav/tabs";
import { requestedTenantFromRequest, resolveTenantScope, type TenantScope } from "../tenant-scope";

export async function requireAskSavedSession(request: Request): Promise<
  { ok: true; tenant: SessionTenant; scope: TenantScope } | { ok: false; response: NextResponse }
> {
  const scoped = await requireApiSessionTenant(request);
  if (!scoped.ok) return scoped;
  if (
    !canAccessTab(
      { isMaster: scoped.tenant.isMaster, allowedTabs: scoped.tenant.allowedTabs },
      ASK_MIKE_TAB_ID
    )
  ) {
    return { ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  const scope = await resolveTenantScope(scoped.tenant, requestedTenantFromRequest(request));
  return { ok: true, tenant: scoped.tenant, scope: scope };
}

/** Combined lists across memberships; a picked tenant or Master stays single. */
export function askSavedTenantIds(scope: TenantScope, fallbackTenantId: string): string[] {
  if (scope && scope.tenantIds && scope.tenantIds.length) return scope.tenantIds.slice();
  const fallback = String(fallbackTenantId || "").trim();
  return fallback ? [fallback] : [];
}

/**
 * Creates attach to the picked tenant, or the JWT home tenant when Combined
 * if that home id is still a current membership. Otherwise the first live
 * membership tenant (scope.tenantIds is tag-then-id sorted).
 */
export function askSavedWriteTenantId(scope: TenantScope, fallbackTenantId: string): string {
  if (scope && scope.mode === "single" && scope.primary && scope.primary.id) {
    return scope.primary.id;
  }
  const ids = scope && scope.tenantIds ? scope.tenantIds : [];
  const home = String(fallbackTenantId || "").trim();
  if (home) {
    for (let i = 0; i < ids.length; i++) {
      if (ids[i] === home) return home;
    }
  }
  if (ids.length) return ids[0];
  return home;
}
