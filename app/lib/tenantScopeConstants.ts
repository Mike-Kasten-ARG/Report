/** Client-safe UC8 tenant-filter constants. Do not import tenant-scope.ts from client modules. */

export const PICK_ONE_TENANT = "Pick one tenant";
export const PICK_ONE_TENANT_STATUS = 400;
/** Machine-readable code that travels with `{ error: PICK_ONE_TENANT }`. */
export const PICK_ONE_TENANT_CODE = "PICK_ONE_TENANT";
/** CRM combined/All-mode copy. Same deny as PICK_ONE_TENANT; do not say "tenant". */
export const PICK_ONE_COMPANY = "Pick one company";

export type PickOneTenantResponseBody = {
  error: typeof PICK_ONE_TENANT;
  code: typeof PICK_ONE_TENANT_CODE;
};

export function pickOneTenantResponseBody(): PickOneTenantResponseBody {
  return { error: PICK_ONE_TENANT, code: PICK_ONE_TENANT_CODE };
}

function pickOneTenantText(value: unknown): string {
  return String(value == null ? "" : value);
}

export function isPickOneTenantError(error: unknown): boolean {
  if (error == null) return false;
  if (typeof error === "object") {
    const rec = error as { error?: unknown; code?: unknown; message?: unknown };
    if (rec.code === PICK_ONE_TENANT_CODE || rec.code === PICK_ONE_TENANT) return true;
    if (
      pickOneTenantText(rec.error).indexOf(PICK_ONE_TENANT) >= 0 ||
      pickOneTenantText(rec.message).indexOf(PICK_ONE_TENANT) >= 0 ||
      pickOneTenantText(rec.code).indexOf(PICK_ONE_TENANT) >= 0
    ) {
      return true;
    }
  }
  const text = pickOneTenantText(error);
  return (
    text.indexOf(PICK_ONE_TENANT) >= 0 ||
    text.indexOf(PICK_ONE_COMPANY) >= 0 ||
    text === PICK_ONE_TENANT_CODE
  );
}
export const EMPTY_TENANT_SCOPE = "Tenant scope is empty";
export const FORBIDDEN_TENANT = "Forbidden tenant";
export const TENANT_NOT_IN_MEMBERSHIPS = "Tenant is not in your memberships";
export const SALESMAN_NOT_IN_SCOPE = "Salesman not in your scope";
export const INVALID_SALESMAN = "Invalid salesman";
export const ALL_TENANTS_SELECTION = "all";
export const ALL_TENANTS_LABEL = "All my tenants";

/**
 * Deterministic tenant order: lowercase company_tag ASC, then id.
 * Shared by login primary pick and TenantScope.sortTenantRefs.
 */
export function compareTenantTagThenId(
  a: { tag?: string | null; id?: string | null },
  b: { tag?: string | null; id?: string | null }
): number {
  const aTag = String(a.tag == null ? "" : a.tag).toLowerCase();
  const bTag = String(b.tag == null ? "" : b.tag).toLowerCase();
  if (aTag < bTag) return -1;
  if (aTag > bTag) return 1;
  const aId = String(a.id == null ? "" : a.id);
  const bId = String(b.id == null ? "" : b.id);
  if (aId < bId) return -1;
  if (aId > bId) return 1;
  return 0;
}
export const TENANT_QUERY_PARAM = "tenant";
export const TENANT_REQUEST_PARAM_KEYS = ["tenant", "tenantId", "companyTag", "_tenant"] as const;
export const SELECT_TENANT_API_PATH = "/api/auth/select-tenant";

/** False while Auth.js is still hydrating and no tenant id is known yet. */
export function tenantContextReady(status: string, tenantId?: string | null) {
  if (String(tenantId || "").trim()) return true;
  return status !== "loading";
}

/**
 * Master tenant switch: drop every sibling tenant key so leftover
 * tenantId/companyTag/_tenant cannot keep the previous tenant in the URL.
 * A specific tenant is written as ?tenant=; "all" / empty strips the param.
 */
export function applyTenantToSearchParams(
  params: URLSearchParams,
  tenantId?: string | null
): URLSearchParams {
  for (let i = 0; i < TENANT_REQUEST_PARAM_KEYS.length; i++) {
    params.delete(TENANT_REQUEST_PARAM_KEYS[i]);
  }
  const id = String(tenantId == null ? "" : tenantId).trim();
  if (id && id.toLowerCase() !== ALL_TENANTS_SELECTION) {
    params.set(TENANT_QUERY_PARAM, id);
  }
  return params;
}
