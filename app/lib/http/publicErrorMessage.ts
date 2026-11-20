/**
 * Client-safe public error copy. Do not import next/server or route helpers here.
 * Dashboard boxes show this for every non-Pick-one error, including JSON parse failures.
 */

import {
  TENANT_SLUG_SPACES,
  TENANT_SLUG_TAKEN,
  TENANT_TAG_HAS_DATA,
  TENANT_TAG_TAKEN,
} from "../auth/tenantMaster";
import {
  EMPTY_TENANT_SCOPE,
  FORBIDDEN_TENANT,
  INVALID_SALESMAN,
  isPickOneTenantError,
  PICK_ONE_COMPANY,
  PICK_ONE_TENANT,
  SALESMAN_NOT_IN_SCOPE,
  TENANT_NOT_IN_MEMBERSHIPS,
} from "../tenantScopeConstants";

/** Machine-readable 500 code. Travels with INTERNAL_ERROR_MESSAGE. */
export const INTERNAL_ERROR_CODE = "INTERNAL";
/** API 500 body. Logged detail stays server-side. */
export const INTERNAL_ERROR_MESSAGE = "Something went wrong";
/** Visible copy in shared error boxes. Never interpolate the raw fetch/parse string. */
export const PUBLIC_UI_ERROR_MESSAGE = "Something went wrong. Please try again.";
/** Shared box heading. Do not say "API Error". */
export const PUBLIC_UI_ERROR_HEADING = "Couldn't load";

/** Log the real failure; return a generic string for 200 row/result payloads. */
export function loggedGenericError(err: unknown, fallback: string, logLabel: string): string {
  console.error("[" + logLabel + "]", err);
  return fallback;
}

const CURATED_ADMIN_COPY = [
  "Username is required.",
  "Password is required.",
  "Select at least one tenant, or mark the user Master.",
  "User id is required",
  "That login is not in public.users.",
  "That login is not on this tenant.",
  "This tenant is missing or could not be loaded.",
  "This account does not have Master access. Ask Mike Admin is limited to Master users.",
  "Couldn't save: invalid email",
  "Salesman users need at least one salesperson code from this company's books.",
  "Tenant not found or inactive",
  "User not found",
  "Tenant not found",
  "User is not on this tenant",
  "tenantId is required",
  EMPTY_TENANT_SCOPE,
  FORBIDDEN_TENANT,
  TENANT_NOT_IN_MEMBERSHIPS,
  SALESMAN_NOT_IN_SCOPE,
  INVALID_SALESMAN,
  "Forbidden",
  "Financial statements aren't available for your role.",
  "Unauthorized",
  "Select a tenant",
  "Session user unavailable",
  TENANT_SLUG_TAKEN,
  TENANT_SLUG_SPACES,
  "Slug must be 1–32 letters, numbers, underscore, or hyphen.",
  TENANT_TAG_TAKEN,
  TENANT_TAG_HAS_DATA,
];

export function publicErrorText(error: unknown): string {
  if (error == null) return "";
  if (typeof error === "string") return error;
  if (typeof error === "object") {
    const rec = error as { error?: unknown; message?: unknown };
    if (rec.error != null && String(rec.error)) return String(rec.error);
    if (rec.message != null && String(rec.message)) return String(rec.message);
  }
  return String(error);
}

/** Pick-one matches return the constant, never a substring that also contains SQL/stack. */
function pickOneUiConstant(error: unknown): string {
  const text = publicErrorText(error);
  if (text.indexOf(PICK_ONE_COMPANY) >= 0) return PICK_ONE_COMPANY;
  return PICK_ONE_TENANT;
}

/** Non-Pick-one dashboard/CRM boxes always use this. */
export function publicUiErrorText(error: unknown): string {
  if (isPickOneTenantError(error)) return pickOneUiConstant(error);
  return PUBLIC_UI_ERROR_MESSAGE;
}

/**
 * Form/editor helper: curated API 4xx and 503 copy stays visible.
 * 5xx, network (status 0 / missing), and parse failures stay generic.
 */
export function apiUiErrorText(error: unknown, status?: number): string {
  if (isPickOneTenantError(error)) return pickOneUiConstant(error);
  const code = Number(status);
  if (code === 503 || (code >= 400 && code < 500)) {
    const text = publicErrorText(error);
    return text || PUBLIC_UI_ERROR_MESSAGE;
  }
  return PUBLIC_UI_ERROR_MESSAGE;
}

/**
 * Admin box: Pick-one is a notice; TenantAuthError / curated form 400s stay;
 * everything else (500s, SQL, JSON parse) is generic.
 */
export function adminUiErrorText(error: unknown): string {
  if (isPickOneTenantError(error)) return pickOneUiConstant(error);
  const text = publicErrorText(error);
  for (let i = 0; i < CURATED_ADMIN_COPY.length; i++) {
    if (text === CURATED_ADMIN_COPY[i]) return text;
  }
  return PUBLIC_UI_ERROR_MESSAGE;
}
