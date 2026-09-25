import { CRM_USER_ROLES } from "../auth/crmRoles";
import {
  DEFAULT_TENANT_USER_TYPE,
  TENANT_USER_TYPES,
} from "../auth/userTypes";
import {
  describeMappingBook,
  planUserMappings,
  type CrmSalesmanMapping,
  type InformSlsmanOpt,
} from "../auth/crmSalesmanAdmin";
import {
  loadAvailableInformSlsman,
  loadTenantCrmSalesmanRows,
  replaceUserCrmSalesman,
} from "../auth/crmSalesmanAdminStore";
import { nteCompanyTagForBook } from "../auth/crmRoles";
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
    crmRoles: CRM_USER_ROLES,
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

export type UserCrmBook = {
  tenantId: string;
  tenantName: string;
  tenantCompanyTag: string;
  book: string;
  role: string | null;
  slsmanCodes: string[];
  mappings: CrmSalesmanMapping[];
  availableSlsman: InformSlsmanOpt[];
  setupError: string | null;
};

export async function loadUserCrmBooks(
  user: ListedUser
): Promise<{ books: UserCrmBook[]; setupError: string | null }> {
  const books: UserCrmBook[] = [];
  let setupError: string | null = null;
  const tenants = user.isMaster
    ? await listActiveTenants()
    : user.memberships.map(function (m) {
        return { id: m.tenantId, name: m.tenantName, company_tag: m.tenantCompanyTag, slug: null, active: true };
      });
  for (let i = 0; i < tenants.length; i++) {
    const tenant = tenants[i];
    try {
      const [mappings, available] = await Promise.all([
        loadTenantCrmSalesmanRows(tenant.id),
        loadAvailableInformSlsman(
          nteCompanyTagForBook({ companyTag: tenant.company_tag, tenantId: tenant.id }) || tenant.company_tag
        ),
      ]);
      const mine: CrmSalesmanMapping[] = [];
      for (let j = 0; j < mappings.length; j++) {
        if (mappings[j].userId === user.id) mine.push(mappings[j]);
      }
      const codes: string[] = [];
      let role: string | null = null;
      for (let j = 0; j < mine.length; j++) {
        if (!role) role = mine[j].role;
        if (mine[j].role === "master") role = "master";
        else if (mine[j].role === "manager" && role !== "master") role = "manager";
        if (mine[j].slsman && mine[j].slsman !== "*") codes.push(mine[j].slsman);
      }
      books.push({
        tenantId: tenant.id,
        tenantName: tenant.name,
        tenantCompanyTag: tenant.company_tag,
        book: mine.length ? describeMappingBook(mine) : "Not mapped",
        role: role,
        slsmanCodes: codes,
        mappings: mine,
        availableSlsman: available,
        setupError: null,
      });
    } catch (e: unknown) {
      const msg = e && typeof e === "object" && "message" in e ? String((e as { message?: string }).message) : "";
      setupError = msg || setupError;
      books.push({
        tenantId: tenant.id,
        tenantName: tenant.name,
        tenantCompanyTag: tenant.company_tag,
        book: "Unavailable",
        role: null,
        slsmanCodes: [],
        mappings: [],
        availableSlsman: [],
        setupError: msg || "CRM salesman table unavailable",
      });
    }
  }
  return { books: books, setupError: setupError };
}

export async function saveUserCrmBook(opts: {
  userId: string;
  tenantId: string;
  role: unknown;
  slsmanCodes?: unknown;
}) {
  const tenant = await findActiveTenantById(opts.tenantId);
  const companyTag =
    nteCompanyTagForBook({
      companyTag: tenant ? tenant.company_tag : null,
      tenantId: opts.tenantId,
    }) ||
    (tenant ? tenant.company_tag : "") ||
    "";
  const available = await loadAvailableInformSlsman(companyTag);
  const availableKeys: string[] = [];
  if (!available.length) {
    const rows = await loadTenantCrmSalesmanRows(opts.tenantId);
    for (let i = 0; i < rows.length; i++) availableKeys.push(rows[i].slsman);
  }
  for (let i = 0; i < available.length; i++) availableKeys.push(available[i].slsman);
  const planned = planUserMappings({
    role: opts.role,
    slsmanCodes: opts.slsmanCodes,
    availableSlsman: availableKeys,
  });
  if (!planned.ok) throw new Error(planned.error);
  return replaceUserCrmSalesman({
    userId: opts.userId,
    tenantId: opts.tenantId,
    rows: planned.rows,
  });
}
