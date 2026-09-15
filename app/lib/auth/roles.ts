export const MEMBERSHIP_ROLES = [
  "owner",
  "admin",
  "finance",
  "sales",
  "warehouse",
  "readonly",
] as const;

export type MembershipRole = (typeof MEMBERSHIP_ROLES)[number];

export const DEFAULT_MEMBERSHIP_ROLE: MembershipRole = "admin";

export const MEMBERSHIP_ROLE_LABELS: Record<MembershipRole, string> = {
  owner: "Owner",
  admin: "Admin — full tenant access",
  finance: "Finance",
  sales: "Sales",
  warehouse: "Warehouse",
  readonly: "Read only",
};

export function isMembershipRole(value: string): value is MembershipRole {
  for (let i = 0; i < MEMBERSHIP_ROLES.length; i++) {
    if (MEMBERSHIP_ROLES[i] === value) return true;
  }
  return false;
}

export function parseMembershipRole(value: unknown, fallback: MembershipRole = DEFAULT_MEMBERSHIP_ROLE): MembershipRole {
  const role = String(value == null ? "" : value).trim().toLowerCase();
  if (isMembershipRole(role)) return role;
  return fallback;
}
