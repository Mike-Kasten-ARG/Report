import { userVisibleOnCrmTenant } from "../auth/crmUserAccess";
import { describeMappingBook, type CrmSalesmanMapping } from "../auth/crmSalesmanAdmin";
import { tenantUiLabel } from "../auth/tenantFilter";

export const CRM_USER_MASTER_TITLE = "CRM User Master";

export type CrmUserMasterRow = {
  id: string;
  username: string;
  active: boolean;
  isMaster: boolean;
  forceDemo?: boolean;
  enabled: boolean;
  granted: boolean;
  book: string;
  role: string | null;
  slsmanCodes: string[];
  mappings: CrmSalesmanMapping[];
};

export function crmAccessOnForRow(opts: {
  enabled: boolean | null;
  tenantCrm: boolean;
  isMaster?: boolean;
  forceDemo?: boolean;
}): boolean {
  if (opts.isMaster || opts.forceDemo) return true;
  if (opts.enabled === false) return false;
  if (opts.enabled === true) return true;
  return !!opts.tenantCrm;
}

export function serializeCrmUserMasterRow(row: CrmUserMasterRow) {
  return {
    id: row.id,
    username: row.username,
    active: row.active,
    isMaster: row.isMaster,
    forceDemo: !!row.forceDemo,
    enabled: row.enabled,
    granted: row.granted,
    book: row.book,
    role: row.role,
    slsmanCodes: row.slsmanCodes.slice(),
  };
}

export function bookFromMappings(mappings: CrmSalesmanMapping[]) {
  const codes: string[] = [];
  let role: string | null = null;
  for (let i = 0; i < mappings.length; i++) {
    if (!role) role = mappings[i].role;
    if (mappings[i].role === "master") role = "master";
    else if (mappings[i].role === "manager" && role !== "master") role = "manager";
    if (mappings[i].slsman && mappings[i].slsman !== "*") codes.push(mappings[i].slsman);
  }
  return {
    role: role,
    slsmanCodes: codes,
    book: mappings.length ? describeMappingBook(mappings) : "Not mapped",
  };
}

export function filterCrmUsersForTenant<T extends { id: string; isMaster?: boolean; memberships?: Array<{ tenantId?: string }> }>(
  users: T[],
  tenantId: string
): T[] {
  const tid = String(tenantId || "").trim();
  const out: T[] = [];
  for (let i = 0; i < users.length; i++) {
    if (userVisibleOnCrmTenant(users[i], tid)) out.push(users[i]);
  }
  return out;
}

export function crmUserMasterLabel(tenant: { name?: string; companyTag?: string } | null) {
  if (!tenant) return CRM_USER_MASTER_TITLE;
  return CRM_USER_MASTER_TITLE + " · " + tenantUiLabel(tenant);
}
