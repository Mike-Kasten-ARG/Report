"use client";

import { useSession } from "next-auth/react";
import { useSearchParams } from "next/navigation";
import { selectedTenantId } from "./auth/tenantFilter";
import {
  ALL_TENANTS_LABEL,
  ALL_TENANTS_SELECTION,
  TENANT_QUERY_PARAM,
  TENANT_REQUEST_PARAM_KEYS,
  tenantContextReady,
} from "./tenantScopeConstants";

export { tenantContextReady };

export { ALL_TENANTS_LABEL, ALL_TENANTS_SELECTION, TENANT_QUERY_PARAM };

export function tenantParamFromSearch(search: URLSearchParams | null | undefined): string {
  if (!search) return "";
  for (let i = 0; i < TENANT_REQUEST_PARAM_KEYS.length; i++) {
    const raw = String(search.get(TENANT_REQUEST_PARAM_KEYS[i]) || "").trim();
    if (!raw) continue;
    if (raw.toLowerCase() === ALL_TENANTS_SELECTION) return "";
    return raw;
  }
  return "";
}

/** URL ?tenant= (or sibling keys). Empty means All my tenants / combined. */
export function useTenantFilterValue() {
  const searchParams = useSearchParams();
  return tenantParamFromSearch(searchParams);
}

/**
 * Tenant id/tag for report fetches and link suffixes.
 * Combined ("All my tenants") returns "" so APIs see no narrowing param.
 */
export function useSelectedTenantId() {
  const fromUrl = useTenantFilterValue();
  const { data } = useSession();
  if (fromUrl) return fromUrl;
  const selection = data && data.user ? String(data.user.tenantSelection || "").trim() : "";
  if (selection && selection.toLowerCase() !== ALL_TENANTS_SELECTION) return selection;
  if (selection.toLowerCase() === ALL_TENANTS_SELECTION) return "";
  return selectedTenantId(data && data.user);
}

export function useTenantContextReady() {
  const tenantId = useSelectedTenantId();
  const { status } = useSession();
  return tenantContextReady(status, tenantId);
}

export function useShowAllTenantsOption() {
  const { data } = useSession();
  const user = data && data.user;
  if (!user || user.isMaster || user.forceDemo) return false;
  const allowed = Array.isArray(user.allowedTenantIds) ? user.allowedTenantIds : [];
  return allowed.length > 1;
}
