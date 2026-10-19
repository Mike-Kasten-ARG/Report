/** Client-safe UC8 tenant-filter constants. Do not import tenant-scope.ts from client modules. */

export const PICK_ONE_TENANT = "Pick one tenant";
export const PICK_ONE_TENANT_STATUS = 400;

export function isPickOneTenantError(error: unknown): boolean {
  return String(error == null ? "" : error).indexOf(PICK_ONE_TENANT) >= 0;
}
export const FORBIDDEN_TENANT = "Forbidden tenant";
export const TENANT_NOT_IN_MEMBERSHIPS = "Tenant is not in your memberships";
export const SALESMAN_NOT_IN_SCOPE = "Salesman not in your scope";
export const INVALID_SALESMAN = "Invalid salesman";
export const ALL_TENANTS_SELECTION = "all";
export const ALL_TENANTS_LABEL = "All my tenants";
export const TENANT_QUERY_PARAM = "tenant";
export const TENANT_REQUEST_PARAM_KEYS = ["tenant", "tenantId", "companyTag", "_tenant"] as const;
export const SELECT_TENANT_API_PATH = "/api/auth/select-tenant";
