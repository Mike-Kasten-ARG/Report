import {
  DEFAULT_TENANT_USER_TYPE,
  TENANT_USER_TYPES,
} from "../auth/userTypes";
import { DEFAULT_MEMBERSHIP_ROLE, MEMBERSHIP_ROLES } from "../auth/roles";
import {
  loadAllUserSalesmanScopes,
  loadAvailableSalesmanCodes,
  saveUserSalesmanScope,
  deleteUserSalesmanScopesNotIn,
} from "../auth/userSalesmanScope";
import { findActiveTenantById, listActiveTenants, type ListedUser } from "../auth/users";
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

export async function saveMembershipSalesmanScopes(
  userId: string,
  items: Array<{ tenantId: string; userType?: unknown; slsmanCodes?: unknown; role?: string }>
) {
  const keep: string[] = [];
  for (let i = 0; i < items.length; i++) {
    const tenantId = String(items[i].tenantId || "").trim();
    if (!tenantId) continue;
    keep.push(tenantId);
    if (items[i].userType == null && items[i].slsmanCodes == null) continue;
    const tenant = await findActiveTenantById(tenantId);
    const available = tenant ? await loadAvailableSalesmanCodes(tenant.company_tag) : [];
    await saveUserSalesmanScope({
      userId: userId,
      tenantId: tenantId,
      userType: items[i].userType != null ? items[i].userType : "tenant_admin",
      slsmanCodes: items[i].slsmanCodes,
      availableCodes: available,
    });
  }
  await deleteUserSalesmanScopesNotIn(userId, keep);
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
