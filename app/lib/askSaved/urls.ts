import { TENANT_QUERY_PARAM } from "../tenantScopeConstants";

export function withTenantQuery(path: string, tenantId?: string | null): string {
  const tenant = String(tenantId || "").trim();
  if (!tenant) return path;
  const join = path.indexOf("?") >= 0 ? "&" : "?";
  return path + join + TENANT_QUERY_PARAM + "=" + encodeURIComponent(tenant);
}

export function askSavedCollectionUrl(tenantId?: string | null): string {
  return withTenantQuery("/api/ask/saved", tenantId);
}

export function askSavedItemUrl(id: string, tenantId?: string | null): string {
  return withTenantQuery("/api/ask/saved/" + String(id || "").trim(), tenantId);
}

export function askScheduleCollectionUrl(tenantId?: string | null): string {
  return withTenantQuery("/api/ask/schedules", tenantId);
}

export function askScheduleItemUrl(id: string, tenantId?: string | null): string {
  return withTenantQuery("/api/ask/schedules/" + String(id || "").trim(), tenantId);
}

export function askScheduleSendTestUrl(id: string, tenantId?: string | null): string {
  return withTenantQuery("/api/ask/schedules/" + String(id || "").trim() + "/send-test", tenantId);
}
