import {
  DEFAULT_MEMBERSHIP_ROLE,
  MEMBERSHIP_ROLE_LABELS,
  isMembershipRole,
  type MembershipRole,
} from "../auth/roles";
import { displayAllowedTabs } from "../nav/tabs";

export type UserMasterMembership = {
  tenantId: string;
  tenantName: string;
  tenantCompanyTag: string;
  role: string;
  allowedTabs: string[] | null;
  userType?: string;
  slsmanCodes?: string[];
  viewCostMargin?: boolean;
  viewCostMarginExplicit?: boolean;
};

export type UserMasterRow = {
  id: string;
  username: string;
  active: boolean;
  isMaster: boolean;
  email?: string | null;
  memberships: UserMasterMembership[];
};

export type UserMasterStatusFilter = "all" | "active" | "inactive";
export type UserMasterKindFilter = "all" | "master" | "end";

export type UserMasterFilters = {
  q?: string;
  status?: UserMasterStatusFilter;
  tenantId?: string;
  role?: string;
  kind?: UserMasterKindFilter;
};

export function isSeededMasterUsername(username: string): boolean {
  return String(username || "").trim().toLowerCase() === "master";
}

export function membershipRoleLabel(role: string): string {
  if (isMembershipRole(role)) return MEMBERSHIP_ROLE_LABELS[role];
  return role || DEFAULT_MEMBERSHIP_ROLE;
}

export function uniqueMembershipRoles(memberships: UserMasterMembership[]): string[] {
  const out: string[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < memberships.length; i++) {
    const role = String(memberships[i].role || "").trim() || DEFAULT_MEMBERSHIP_ROLE;
    if (seen[role]) continue;
    seen[role] = true;
    out.push(role);
  }
  return out;
}

export function serializeUserMasterRow(user: UserMasterRow) {
  const roles = uniqueMembershipRoles(user.memberships);
  const roleLabels: string[] = [];
  for (let i = 0; i < roles.length; i++) roleLabels.push(membershipRoleLabel(roles[i]));
  return {
    id: user.id,
    username: user.username,
    active: user.active,
    isMaster: user.isMaster,
    email: user.email || null,
    seededMaster: isSeededMasterUsername(user.username),
    memberships: user.memberships.map(function (m) {
      return {
        tenantId: m.tenantId,
        tenantName: m.tenantName,
        tenantCompanyTag: m.tenantCompanyTag,
        role: m.role,
        allowedTabs: displayAllowedTabs(m.allowedTabs),
        userType: m.userType || "tenant_admin",
        slsmanCodes: Array.isArray(m.slsmanCodes) ? m.slsmanCodes : [],
        viewCostMargin: m.viewCostMargin,
        viewCostMarginExplicit: !!m.viewCostMarginExplicit,
      };
    }),
    roles: roles,
    roleLabels: roleLabels,
  };
}

function includesIgnoreCase(haystack: string, needle: string): boolean {
  return haystack.toLowerCase().indexOf(needle) >= 0;
}

export function parseUserMasterFilters(input: {
  q?: string | null;
  status?: string | null;
  tenantId?: string | null;
  role?: string | null;
  kind?: string | null;
}): UserMasterFilters {
  const q = String(input.q || "").trim();
  const statusRaw = String(input.status || "all").trim().toLowerCase();
  const kindRaw = String(input.kind || "all").trim().toLowerCase();
  const tenantId = String(input.tenantId || "").trim();
  const role = String(input.role || "").trim().toLowerCase();
  return {
    q: q,
    status: statusRaw === "active" || statusRaw === "inactive" ? statusRaw : "all",
    tenantId: tenantId,
    role: role && role !== "all" ? role : "",
    kind: kindRaw === "master" || kindRaw === "end" ? kindRaw : "all",
  };
}

export function userMatchesMasterFilters(user: UserMasterRow, filters: UserMasterFilters): boolean {
  if (filters.status === "active" && !user.active) return false;
  if (filters.status === "inactive" && user.active) return false;
  if (filters.kind === "master" && !user.isMaster) return false;
  if (filters.kind === "end" && user.isMaster) return false;
  if (filters.tenantId) {
    let inTenant = false;
    for (let i = 0; i < user.memberships.length; i++) {
      if (user.memberships[i].tenantId === filters.tenantId) {
        inTenant = true;
        break;
      }
    }
    if (!inTenant && !user.isMaster) return false;
    if (!inTenant && user.isMaster) {
      // Masters can sign into any tenant; keep them visible unless a membership
      // filter is also asking for a specific role on that tenant.
      if (filters.role) return false;
    }
  }
  if (filters.role) {
    let hasRole = false;
    for (let i = 0; i < user.memberships.length; i++) {
      const mem = user.memberships[i];
      if (filters.tenantId && mem.tenantId !== filters.tenantId) continue;
      if (String(mem.role || "").toLowerCase() === filters.role) {
        hasRole = true;
        break;
      }
    }
    if (!hasRole) return false;
  }
  const q = String(filters.q || "").trim().toLowerCase();
  if (!q) return true;
  if (includesIgnoreCase(user.username, q)) return true;
  if (user.email && includesIgnoreCase(user.email, q)) return true;
  for (let i = 0; i < user.memberships.length; i++) {
    const mem = user.memberships[i];
    if (includesIgnoreCase(mem.tenantName, q)) return true;
    if (includesIgnoreCase(mem.tenantCompanyTag, q)) return true;
    if (includesIgnoreCase(membershipRoleLabel(mem.role), q)) return true;
  }
  if (user.isMaster && includesIgnoreCase("master", q)) return true;
  return false;
}

export function filterUserMasterRows(users: UserMasterRow[], filters: UserMasterFilters): UserMasterRow[] {
  const out: UserMasterRow[] = [];
  for (let i = 0; i < users.length; i++) {
    if (userMatchesMasterFilters(users[i], filters)) out.push(users[i]);
  }
  return out;
}

export function parseStringIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < value.length; i++) {
    const id = String(value[i] || "").trim();
    if (!id || seen[id]) continue;
    seen[id] = true;
    out.push(id);
  }
  return out;
}
