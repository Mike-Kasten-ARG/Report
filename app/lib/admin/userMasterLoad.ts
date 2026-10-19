import {
  DEFAULT_TENANT_USER_TYPE,
  TENANT_USER_TYPES,
} from "../auth/userTypes";
import { DEFAULT_MEMBERSHIP_ROLE, MEMBERSHIP_ROLES } from "../auth/roles";
import { inheritUserTypeFromMemberships, parseTenantUserType, parseTenantUserTypeOrNull, USER_TYPE_REQUIRED } from "../auth/userTypes";
import { validateAssignedSalesmanCodes } from "../auth/salesmanFilter";
import {
  loadAllUserSalesmanScopes,
  loadAvailableSalesmanCodes,
  saveUserSalesmanScope,
  deleteUserSalesmanScopesNotIn,
} from "../auth/userSalesmanScope";
import {
  findActiveTenantById,
  listActiveTenants,
  listInactiveMembershipTenantIds,
  type ListedUser,
} from "../auth/users";
import { GRANTABLE_TABS } from "../nav/tabs";
import {
  filterUserMasterRows,
  parseUserMasterFilters,
  serializeUserMasterRow,
  type UserMasterFilters,
} from "./userMaster";

export function catalogPayload() {
  return {
    roles: MEMBERSHIP_ROLES,
    defaultRole: DEFAULT_MEMBERSHIP_ROLE,
    userTypes: TENANT_USER_TYPES,
    defaultUserType: DEFAULT_TENANT_USER_TYPE,
    grantableTabs: GRANTABLE_TABS.map(function (tab) {
      return { id: tab.id, name: tab.name };
    }),
  };
}

export function serializeTenants(tenants: Awaited<ReturnType<typeof listActiveTenants>>) {
  return tenants.map(function (t) {
    return { id: t.id, name: t.name, companyTag: t.company_tag };
  });
}

export async function attachUserSalesmanScopes(users: ListedUser[]): Promise<ListedUser[]> {
  const scopes = await loadAllUserSalesmanScopes();
  const byKey: Record<string, { userType: string; slsmanCodes: string[] }> = {};
  for (let i = 0; i < scopes.length; i++) {
    byKey[scopes[i].userId + ":" + scopes[i].tenantId] = {
      userType: scopes[i].userType,
      slsmanCodes: scopes[i].slsmanCodes,
    };
  }
  return users.map(function (user) {
    return {
      ...user,
      memberships: user.memberships.map(function (m) {
        const scope = byKey[user.id + ":" + m.tenantId];
        return {
          ...m,
          userType: scope ? scope.userType : "tenant_admin",
          slsmanCodes: scope ? scope.slsmanCodes : [],
        };
      }),
    };
  });
}

async function planMembershipSalesmanScopes(
  userId: string,
  items: Array<{ tenantId: string; userType?: unknown; slsmanCodes?: unknown; role?: string }>
) {
  const inactiveIds = await listInactiveMembershipTenantIds(userId);
  const inactive: Record<string, boolean> = {};
  for (let i = 0; i < inactiveIds.length; i++) inactive[inactiveIds[i]] = true;

  const keep: string[] = inactiveIds.slice();
  const writes: Array<{
    tenantId: string;
    userType: unknown;
    slsmanCodes: unknown;
    availableCodes: Awaited<ReturnType<typeof loadAvailableSalesmanCodes>>;
  }> = [];

  const scopes = await loadAllUserSalesmanScopes();
  const existingTypeByTenant: Record<string, string> = {};
  const existingMemberships: Array<{ userType?: unknown }> = [];
  for (let i = 0; i < scopes.length; i++) {
    if (scopes[i].userId !== userId) continue;
    existingTypeByTenant[scopes[i].tenantId] = scopes[i].userType;
    existingMemberships.push({ userType: scopes[i].userType });
  }
  const inherited = inheritUserTypeFromMemberships(existingMemberships);

  for (let i = 0; i < items.length; i++) {
    const tenantId = String(items[i].tenantId || "").trim();
    if (!tenantId) continue;
    if (inactive[tenantId]) continue;
    keep.push(tenantId);
    const isNew = !existingTypeByTenant[tenantId];
    if (items[i].userType == null && items[i].slsmanCodes == null && !isNew) continue;
    const tenant = await findActiveTenantById(tenantId);
    if (!tenant) throw new Error("Tenant not found or inactive");
    const available = await loadAvailableSalesmanCodes(tenant.company_tag);
    let userType = items[i].userType;
    if (userType == null || String(userType).trim() === "") {
      if (isNew) {
        if (inherited) userType = inherited;
        else throw new Error(USER_TYPE_REQUIRED);
      } else {
        userType = existingTypeByTenant[tenantId];
        if (userType == null || String(userType).trim() === "") throw new Error(USER_TYPE_REQUIRED);
      }
    }
    if (isNew && !parseTenantUserTypeOrNull(userType) && !inherited) {
      throw new Error(USER_TYPE_REQUIRED);
    }
    const parsed = parseTenantUserType(userType);
    if (parsed === "salesman") {
      const checked = validateAssignedSalesmanCodes(items[i].slsmanCodes, available);
      if (!checked.ok) throw new Error(checked.error);
      if (!checked.codes.length) {
        throw new Error("Salesman users need at least one salesperson code from this company's books.");
      }
    }
    writes.push({
      tenantId: tenantId,
      userType: userType,
      slsmanCodes: items[i].slsmanCodes,
      availableCodes: available,
    });
  }
  return { keep: keep, writes: writes };
}

export async function validateMembershipSalesmanScopes(
  userId: string,
  items: Array<{ tenantId: string; userType?: unknown; slsmanCodes?: unknown; role?: string }>
) {
  await planMembershipSalesmanScopes(userId, items);
}

export async function saveMembershipSalesmanScopes(
  userId: string,
  items: Array<{ tenantId: string; userType?: unknown; slsmanCodes?: unknown; role?: string }>
) {
  const plan = await planMembershipSalesmanScopes(userId, items);
  for (let i = 0; i < plan.writes.length; i++) {
    const item = plan.writes[i];
    await saveUserSalesmanScope({
      userId: userId,
      tenantId: item.tenantId,
      userType: item.userType,
      slsmanCodes: item.slsmanCodes,
      availableCodes: item.availableCodes,
    });
  }
  await deleteUserSalesmanScopesNotIn(userId, plan.keep);
}

export function listedToMasterRows(users: ListedUser[]) {
  return users.map(function (u) {
    return {
      id: u.id,
      username: u.username,
      active: u.active,
      isMaster: u.isMaster,
      memberships: u.memberships,
    };
  });
}

export function filterListedUsers(users: ListedUser[], filters: UserMasterFilters) {
  return filterUserMasterRows(listedToMasterRows(users), filters);
}

export function parseFiltersFromSearch(searchParams: URLSearchParams) {
  return parseUserMasterFilters({
    q: searchParams.get("q"),
    status: searchParams.get("status"),
    tenantId: searchParams.get("tenantId"),
    role: searchParams.get("role"),
    kind: searchParams.get("kind"),
  });
}

export function serializeListedUsers(users: ListedUser[], filters?: UserMasterFilters) {
  const rows = filters ? filterListedUsers(users, filters) : listedToMasterRows(users);
  return rows.map(serializeUserMasterRow);
}
