/**
 * Ask Mike CRM territory + account assignment helpers.
 * Coder 5 chrome should import from ../auth/crmAcl (re-exports this module).
 * Ownership overlay only — never ALTER NTE_*. Not Hermes.
 */

import {
  crmScopeSeesAll,
  isMasterSlsmanWildcard,
  normalizeSalesmanKey,
  salesmanKeysMatch,
  textKey,
  uniqueSalesmanKeys,
  type CrmBookScope,
} from "../auth/crmRoles";

export const CRM_TERRITORIES_TABLE = "public.crm_territories";
export const CRM_ACCOUNT_ASSIGNMENTS_TABLE = "public.crm_account_assignments";
export const CRM_ACCOUNT_ASSIGNMENT_HISTORY_TABLE = "public.crm_account_assignment_history";
export const CRM_ASSIGNMENT_SQL = "app/lib/crm/assignment.sql";

export type CrmTerritory = {
  id: string;
  tenantId: string;
  name: string;
  slsman: string;
  geo: string;
  branch: string;
  customerType: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
};

export type CrmTerritoryWrite = {
  name: string;
  slsman: string;
  geo?: string;
  branch?: string;
  customerType?: string;
  active?: boolean;
};

export type CrmAccountAssignment = {
  id: string;
  tenantId: string;
  customerNum: string;
  slsman: string;
  territoryId: string;
  assignedByUserId: string;
  assignedByLabel: string;
  assignedAt: string;
  reason: string;
};

export type CrmAssignmentWrite = {
  customerNum: string;
  slsman: string;
  territoryId?: string;
  reason?: string;
};

export type CrmAssignmentHistoryEntry = {
  id: string;
  tenantId: string;
  customerNum: string;
  fromSlsman: string;
  toSlsman: string;
  fromTerritoryId: string;
  toTerritoryId: string;
  actorUserId: string;
  actorLabel: string;
  assignedAt: string;
  reason: string;
};

export type CrmTerritoryMatchTarget = {
  customerNum: string;
  slsman?: string | null;
  geo?: string | null;
  branch?: string | null;
  customerType?: string | null;
};

export type CrmAssignmentParseError = { error: string };

export function isAssignmentParseError<T>(
  value: T | CrmAssignmentParseError
): value is CrmAssignmentParseError {
  return !!(value && typeof value === "object" && "error" in value);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function firstPresent(row: Record<string, unknown>, keys: string[]): unknown {
  for (let i = 0; i < keys.length; i++) {
    if (Object.prototype.hasOwnProperty.call(row, keys[i]) && row[keys[i]] !== undefined) {
      return row[keys[i]];
    }
  }
  const wanted = keys.map(function (key) {
    return key.toLowerCase();
  });
  const names = Object.keys(row);
  for (let i = 0; i < names.length; i++) {
    if (wanted.indexOf(names[i].toLowerCase()) >= 0) return row[names[i]];
  }
  return undefined;
}

function hasOwn(row: Record<string, unknown>, keys: string[]): boolean {
  for (let i = 0; i < keys.length; i++) {
    if (Object.prototype.hasOwnProperty.call(row, keys[i])) return true;
  }
  return false;
}

export function optionalAssignmentText(value: unknown): string {
  return textKey(value);
}

/** Case-insensitive unique customer / Inform keys; keeps first-seen casing. */
export function mergeBookCustomerNums(a?: string[] | null, b?: string[] | null): string[] {
  const left: string[] = a || [];
  const right: string[] = b || [];
  return uniqueSalesmanKeys(left.concat(right));
}

export function canManageCrmAssignments(scope?: Pick<CrmBookScope, "role"> | null): boolean {
  return !!scope && (scope.role === "manager" || scope.role === "master");
}

export function canAssignToSlsman(scope: CrmBookScope | null | undefined, slsman: unknown): boolean {
  if (crmScopeSeesAll(scope)) return true;
  if (isMasterSlsmanWildcard(slsman)) return false;
  return salesmanKeysMatch(slsman, scope && scope.salesmanKeys);
}

/** Assignment is visible when the signed-in book owns the slsman or the customer. */
export function assignmentVisibleToScope(
  scope: CrmBookScope | null | undefined,
  assignment: { slsman?: unknown; customerNum?: unknown }
): boolean {
  if (crmScopeSeesAll(scope)) return true;
  if (salesmanKeysMatch(assignment.slsman, scope && scope.salesmanKeys)) return true;
  const nums = scope && scope.customerNums;
  if (nums == null) return salesmanKeysMatch(assignment.slsman, scope && scope.salesmanKeys);
  const needle = normalizeSalesmanKey(assignment.customerNum);
  if (!needle) return false;
  for (let i = 0; i < nums.length; i++) {
    if (normalizeSalesmanKey(nums[i]) === needle) return true;
  }
  return false;
}

export function territoryRuleFields(territory: {
  slsman?: string | null;
  geo?: string | null;
  branch?: string | null;
  customerType?: string | null;
}): { slsman: string; geo: string; branch: string; customerType: string } {
  return {
    slsman: optionalAssignmentText(territory.slsman),
    geo: optionalAssignmentText(territory.geo),
    branch: optionalAssignmentText(territory.branch),
    customerType: optionalAssignmentText(territory.customerType),
  };
}

function dimMatch(rule: string, value: unknown): boolean {
  if (!rule) return true;
  const got = normalizeSalesmanKey(value);
  if (!got) return false;
  return got === normalizeSalesmanKey(rule);
}

/**
 * Territory match is AND across set dimensions (salesperson / geo / branch / customer type).
 * Empty dimensions are wildcards.
 */
export function matchTerritoryRule(
  territory: {
    slsman?: string | null;
    geo?: string | null;
    branch?: string | null;
    customerType?: string | null;
    active?: boolean;
  },
  target: CrmTerritoryMatchTarget
): boolean {
  if (territory && territory.active === false) return false;
  const rules = territoryRuleFields(territory || {});
  if (!rules.slsman && !rules.geo && !rules.branch && !rules.customerType) return false;
  if (!optionalAssignmentText(target && target.customerNum)) return false;
  return (
    dimMatch(rules.slsman, target.slsman) &&
    dimMatch(rules.geo, target.geo) &&
    dimMatch(rules.branch, target.branch) &&
    dimMatch(rules.customerType, target.customerType)
  );
}

export function accountsMatchingTerritory<T extends CrmTerritoryMatchTarget>(
  territory: {
    slsman?: string | null;
    geo?: string | null;
    branch?: string | null;
    customerType?: string | null;
    active?: boolean;
  },
  accounts: T[]
): T[] {
  const list = Array.isArray(accounts) ? accounts : [];
  const out: T[] = [];
  for (let i = 0; i < list.length; i++) {
    if (matchTerritoryRule(territory, list[i])) out.push(list[i]);
  }
  return out;
}

export function isAccountReassignment(fromSlsman: unknown, toSlsman: unknown): boolean {
  const from = optionalAssignmentText(fromSlsman);
  const to = optionalAssignmentText(toSlsman);
  if (!to) return false;
  if (!from) return true;
  return normalizeSalesmanKey(from) !== normalizeSalesmanKey(to);
}

export function buildAssignmentHistoryEntry(opts: {
  id?: string;
  tenantId?: string;
  customerNum: string;
  fromSlsman?: string | null;
  toSlsman: string;
  fromTerritoryId?: string | null;
  toTerritoryId?: string | null;
  actorUserId?: string | null;
  actorLabel?: string | null;
  assignedAt?: string | null;
  reason?: string | null;
}): CrmAssignmentHistoryEntry {
  const actorId = optionalAssignmentText(opts.actorUserId);
  const actorLabel = optionalAssignmentText(opts.actorLabel) || actorId;
  return {
    id: optionalAssignmentText(opts.id),
    tenantId: optionalAssignmentText(opts.tenantId),
    customerNum: optionalAssignmentText(opts.customerNum),
    fromSlsman: optionalAssignmentText(opts.fromSlsman),
    toSlsman: optionalAssignmentText(opts.toSlsman),
    fromTerritoryId: optionalAssignmentText(opts.fromTerritoryId),
    toTerritoryId: optionalAssignmentText(opts.toTerritoryId),
    actorUserId: actorId,
    actorLabel: actorLabel,
    assignedAt: optionalAssignmentText(opts.assignedAt),
    reason: optionalAssignmentText(opts.reason),
  };
}

export function parseTerritoryWrite(body: unknown): CrmTerritoryWrite | CrmAssignmentParseError {
  const row = asRecord(body);
  if (!row) return { error: "JSON body is required" };
  const name = optionalAssignmentText(firstPresent(row, ["name", "territoryName", "territory_name"]));
  const slsman = optionalAssignmentText(firstPresent(row, ["slsman", "salesperson", "owner"]));
  if (!name) return { error: "Territory name is required" };
  if (!slsman) return { error: "Territory salesperson (slsman) is required" };
  if (isMasterSlsmanWildcard(slsman)) return { error: "Territory slsman cannot be the master wildcard" };
  const write: CrmTerritoryWrite = { name: name, slsman: slsman };
  const geo = optionalAssignmentText(firstPresent(row, ["geo", "state", "region"]));
  const branch = optionalAssignmentText(firstPresent(row, ["branch"]));
  const customerType = optionalAssignmentText(
    firstPresent(row, ["customerType", "customer_type", "custType", "type"])
  );
  if (geo) write.geo = geo;
  if (branch) write.branch = branch;
  if (customerType) write.customerType = customerType;
  if (hasOwn(row, ["active"])) {
    const raw = firstPresent(row, ["active"]);
    write.active = raw === true || raw === "true" || raw === 1 || raw === "1";
  }
  return write;
}

export function parseTerritoryPatch(body: unknown): Partial<CrmTerritoryWrite> | CrmAssignmentParseError {
  const row = asRecord(body);
  if (!row) return { error: "JSON body is required" };
  const patch: Partial<CrmTerritoryWrite> = {};
  let any = false;
  if (hasOwn(row, ["name", "territoryName", "territory_name"])) {
    const name = optionalAssignmentText(firstPresent(row, ["name", "territoryName", "territory_name"]));
    if (!name) return { error: "Territory name is required" };
    patch.name = name;
    any = true;
  }
  if (hasOwn(row, ["slsman", "salesperson", "owner"])) {
    const slsman = optionalAssignmentText(firstPresent(row, ["slsman", "salesperson", "owner"]));
    if (!slsman) return { error: "Territory salesperson (slsman) is required" };
    if (isMasterSlsmanWildcard(slsman)) return { error: "Territory slsman cannot be the master wildcard" };
    patch.slsman = slsman;
    any = true;
  }
  if (hasOwn(row, ["geo", "state", "region"])) {
    patch.geo = optionalAssignmentText(firstPresent(row, ["geo", "state", "region"]));
    any = true;
  }
  if (hasOwn(row, ["branch"])) {
    patch.branch = optionalAssignmentText(firstPresent(row, ["branch"]));
    any = true;
  }
  if (hasOwn(row, ["customerType", "customer_type", "custType", "type"])) {
    patch.customerType = optionalAssignmentText(
      firstPresent(row, ["customerType", "customer_type", "custType", "type"])
    );
    any = true;
  }
  if (hasOwn(row, ["active"])) {
    const raw = firstPresent(row, ["active"]);
    patch.active = raw === true || raw === "true" || raw === 1 || raw === "1";
    any = true;
  }
  if (!any) return { error: "No territory fields to update" };
  return patch;
}

export function parseAssignmentWrite(body: unknown): CrmAssignmentWrite | CrmAssignmentParseError {
  const row = asRecord(body);
  if (!row) return { error: "JSON body is required" };
  const customerNum = optionalAssignmentText(
    firstPresent(row, ["customerNum", "customer_num", "custNum", "accountNumber", "nteCustomerId"])
  );
  const slsman = optionalAssignmentText(firstPresent(row, ["slsman", "salesperson", "owner", "toSlsman", "to"]));
  if (!customerNum) return { error: "customerNum is required" };
  if (!slsman) return { error: "slsman is required" };
  if (isMasterSlsmanWildcard(slsman)) return { error: "Assignment slsman cannot be the master wildcard" };
  const write: CrmAssignmentWrite = { customerNum: customerNum, slsman: slsman };
  const territoryId = optionalAssignmentText(firstPresent(row, ["territoryId", "territory_id"]));
  const reason = optionalAssignmentText(firstPresent(row, ["reason"]));
  if (territoryId) write.territoryId = territoryId;
  if (reason) write.reason = reason;
  return write;
}

export function parseApplyTerritoryBody(body: unknown): {
  customerNums: string[];
  accounts: CrmTerritoryMatchTarget[];
  reason: string;
} {
  const row = asRecord(body) || {};
  const customerNums = uniqueSalesmanKeys(firstPresent(row, ["customerNums", "customer_nums", "custNums"]) || []);
  const rawAccounts = firstPresent(row, ["accounts"]);
  const accounts: CrmTerritoryMatchTarget[] = [];
  if (Array.isArray(rawAccounts)) {
    for (let i = 0; i < rawAccounts.length; i++) {
      const item = asRecord(rawAccounts[i]);
      if (!item) continue;
      const customerNum = optionalAssignmentText(
        firstPresent(item, ["customerNum", "customer_num", "custNum", "accountNumber", "nteCustomerId"])
      );
      if (!customerNum) continue;
      accounts.push({
        customerNum: customerNum,
        slsman: optionalAssignmentText(firstPresent(item, ["slsman", "salesperson"])),
        geo: optionalAssignmentText(firstPresent(item, ["geo", "state", "region"])),
        branch: optionalAssignmentText(firstPresent(item, ["branch"])),
        customerType: optionalAssignmentText(
          firstPresent(item, ["customerType", "customer_type", "custType", "type"])
        ),
      });
    }
  }
  return {
    customerNums: customerNums,
    accounts: accounts,
    reason: optionalAssignmentText(firstPresent(row, ["reason"])),
  };
}

export function serializeCrmTerritory(row: CrmTerritory) {
  return {
    id: row.id,
    tenantId: row.tenantId,
    name: row.name,
    slsman: row.slsman,
    geo: row.geo || null,
    branch: row.branch || null,
    customerType: row.customerType || null,
    active: row.active,
    createdAt: row.createdAt || null,
    updatedAt: row.updatedAt || null,
    createdBy: row.createdBy || null,
  };
}

export function serializeCrmAssignment(row: CrmAccountAssignment) {
  return {
    id: row.id,
    tenantId: row.tenantId,
    customerNum: row.customerNum,
    slsman: row.slsman,
    territoryId: row.territoryId || null,
    assignedByUserId: row.assignedByUserId || null,
    assignedByLabel: row.assignedByLabel || null,
    assignedAt: row.assignedAt || null,
    reason: row.reason || null,
  };
}

export function serializeCrmAssignmentHistory(row: CrmAssignmentHistoryEntry) {
  return {
    id: row.id,
    tenantId: row.tenantId,
    customerNum: row.customerNum,
    fromSlsman: row.fromSlsman || null,
    toSlsman: row.toSlsman,
    fromTerritoryId: row.fromTerritoryId || null,
    toTerritoryId: row.toTerritoryId || null,
    actorUserId: row.actorUserId || null,
    actorLabel: row.actorLabel || null,
    assignedAt: row.assignedAt || null,
    reason: row.reason || null,
  };
}
