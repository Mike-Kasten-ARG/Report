/**
 * UC3 Lane A tenant user types. Layered on top of page-level tab grants.
 * Platform Master (`users.is_master`) is not a tenant type.
 */

export const TENANT_USER_TYPES = ["tenant_admin", "salesman"] as const;

export type TenantUserType = (typeof TENANT_USER_TYPES)[number];

export const DEFAULT_TENANT_USER_TYPE: TenantUserType = "tenant_admin";

export const TENANT_USER_TYPE_LABELS: Record<TenantUserType, string> = {
  tenant_admin: "Tenant Admin",
  salesman: "Salesman",
};

export const SALESMAN_NONE_SENTINEL = "__none__";

function str(value: unknown) {
  return String(value == null ? "" : value).trim();
}

export function isTenantUserType(value: string): value is TenantUserType {
  for (let i = 0; i < TENANT_USER_TYPES.length; i++) {
    if (TENANT_USER_TYPES[i] === value) return true;
  }
  return false;
}

export function parseTenantUserType(
  value: unknown,
  fallback: TenantUserType = DEFAULT_TENANT_USER_TYPE
): TenantUserType {
  const raw = str(value).toLowerCase();
  if (isTenantUserType(raw)) return raw;
  return fallback;
}

export function parseTenantUserTypeOrNull(value: unknown): TenantUserType | null {
  const raw = str(value).toLowerCase();
  if (isTenantUserType(raw)) return raw;
  return null;
}

/** Inherit a type only when every existing membership shares one. */
export function inheritUserTypeFromMemberships(
  memberships: Array<{ userType?: unknown } | null | undefined> | null | undefined
): TenantUserType | null {
  const list = Array.isArray(memberships) ? memberships : [];
  const types: TenantUserType[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    const parsed = parseTenantUserTypeOrNull(row && row.userType);
    if (!parsed) continue;
    if (seen[parsed]) continue;
    seen[parsed] = true;
    types.push(parsed);
  }
  if (types.length === 1) return types[0];
  return null;
}

export const USER_TYPE_REQUIRED = "User type is required";

/** Membership role written alongside user_type so existing role columns stay valid. */
export function membershipRoleForUserType(userType: TenantUserType, previousRole?: string): string {
  if (userType === "salesman") return "sales";
  const prev = str(previousRole).toLowerCase();
  if (prev && prev !== "sales") return prev;
  return "admin";
}

export type LegacyUserTypeHints = {
  isMaster?: boolean;
  forceDemo?: boolean;
  username?: string;
  membershipRole?: string | null;
  crmRole?: string | null;
  crmSlsmanCodes?: string[] | null;
};

function realInformCodes(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  const out: string[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < values.length; i++) {
    const code = str(values[i]);
    const key = code.toLowerCase();
    if (!code || code === "*" || seen[key]) continue;
    seen[key] = true;
    out.push(code);
  }
  return out;
}

/**
 * Map an existing user onto Tenant Admin or Salesman.
 * Admins / masters / Demo / CRM manager-or-wildcard → Tenant Admin.
 * Users already tied to a real Inform salesman code → Salesman.
 */
export function mapLegacyToUserType(hints: LegacyUserTypeHints): {
  userType: TenantUserType;
  slsmanCodes: string[];
} {
  const username = str(hints.username).toLowerCase();
  if (hints.isMaster || hints.forceDemo || username === "demo") {
    return { userType: "tenant_admin", slsmanCodes: [] };
  }
  const codes = realInformCodes(hints.crmSlsmanCodes);
  const crmRole = str(hints.crmRole).toLowerCase();
  const membershipRole = str(hints.membershipRole).toLowerCase();
  if (crmRole === "salesperson" && codes.length) {
    return { userType: "salesman", slsmanCodes: codes };
  }
  if (membershipRole === "sales" && codes.length) {
    return { userType: "salesman", slsmanCodes: codes };
  }
  return { userType: "tenant_admin", slsmanCodes: [] };
}

export function userTypeLabel(value: unknown): string {
  const type = parseTenantUserType(value);
  return TENANT_USER_TYPE_LABELS[type];
}
