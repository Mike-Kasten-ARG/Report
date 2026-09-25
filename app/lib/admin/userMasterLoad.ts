import { DEFAULT_MEMBERSHIP_ROLE, MEMBERSHIP_ROLES } from "../auth/roles";
import { listActiveTenants, type ListedUser } from "../auth/users";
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
