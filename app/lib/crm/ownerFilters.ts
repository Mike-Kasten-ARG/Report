/**
 * Ask Mike CRM owner chips + URL filters.
 * Codes are Inform owners (H / Ct / Sb). Unassigned is not a team code.
 * Master / slsman='*' is a role, never an owner chip.
 *
 * Import ACL from crmAcl — do not rewrite helpers.
 */

import {
  crmScopeAllowsOwner,
  crmScopeSeesAll,
  customerNumsMatch,
  isUnassignedCrmOwner,
  normalizeSalesmanKey,
  salesmanKeysMatch,
  uniqueSalesmanKeys,
  type CrmBookScope,
} from "../auth/crmAcl";

export const CRM_OWNER_PARAM = "owner";
export const CRM_CANONICAL_OWNERS = ["H", "Ct", "Sb"] as const;
export const CRM_UNASSIGNED_OWNER = "Unassigned";

export type CrmOwnerChip = {
  key: string;
  label: string;
  title: string;
};

function rawOwner(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

/** Master / wildcard / admin are roles — never owner chips. */
export function isCrmRoleOwnerLabel(value: unknown): boolean {
  const key = normalizeSalesmanKey(value);
  return key === "*" || key === "master" || key === "admin" || key === "administrator";
}

/** Canonical chip key: H / Ct / Sb / Unassigned / other Inform codes. Empty when the value is a role. */
export function canonicalCrmOwnerKey(value: unknown): string {
  if (isCrmRoleOwnerLabel(value)) return "";
  if (isUnassignedCrmOwner(value)) return CRM_UNASSIGNED_OWNER;
  const raw = rawOwner(value);
  if (!raw) return CRM_UNASSIGNED_OWNER;
  const norm = normalizeSalesmanKey(raw);
  for (let i = 0; i < CRM_CANONICAL_OWNERS.length; i++) {
    if (normalizeSalesmanKey(CRM_CANONICAL_OWNERS[i]) === norm) return CRM_CANONICAL_OWNERS[i];
  }
  const keys = uniqueSalesmanKeys([raw]);
  return keys[0] || raw;
}

/** Table / chip label. Never "Master". */
export function displayCrmOwner(value: unknown): string {
  const key = canonicalCrmOwnerKey(value);
  return key || CRM_UNASSIGNED_OWNER;
}

export function parseOwnerFilterParam(value: unknown): string {
  const raw = rawOwner(value);
  if (!raw || normalizeSalesmanKey(raw) === "all") return "";
  if (isCrmRoleOwnerLabel(raw)) return "";
  return canonicalCrmOwnerKey(raw);
}

export function ownerFilterFromParams(
  searchParams: { owner?: string | string[] } | URLSearchParams | null | undefined
): string {
  if (!searchParams) return "";
  if (typeof (searchParams as URLSearchParams).get === "function") {
    return parseOwnerFilterParam((searchParams as URLSearchParams).get(CRM_OWNER_PARAM));
  }
  const raw = (searchParams as { owner?: string | string[] }).owner;
  return parseOwnerFilterParam(Array.isArray(raw) ? raw[0] : raw);
}

/** Chips for this book. Salespeople see assigned codes only. Managers see the team. Admins see H / Ct / Sb / Unassigned. */
export function crmOwnerChips(scope?: CrmBookScope | null): CrmOwnerChip[] {
  const chips: CrmOwnerChip[] = [
    { key: "", label: "All owners", title: "Every owner in this book" },
  ];
  const seesAll = crmScopeSeesAll(scope);
  const liveKeys = uniqueSalesmanKeys(scope && scope.salesmanKeys);
  const keys = seesAll ? CRM_CANONICAL_OWNERS.slice() : liveKeys;
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < keys.length; i++) {
    const key = canonicalCrmOwnerKey(keys[i]);
    if (!key || key === CRM_UNASSIGNED_OWNER || seen[normalizeSalesmanKey(key)]) continue;
    if (!seesAll && !crmScopeAllowsOwner(scope, key)) continue;
    seen[normalizeSalesmanKey(key)] = true;
    chips.push({
      key: key,
      label: key,
      title: "Owner " + key,
    });
  }
  if (seesAll) {
    chips.push({
      key: CRM_UNASSIGNED_OWNER,
      label: CRM_UNASSIGNED_OWNER,
      title: "No Inform owner code",
    });
  }
  return chips;
}

export function ownerMatchesFilter(owner: unknown, filter?: string | null): boolean {
  const key = parseOwnerFilterParam(filter);
  if (!key) return true;
  if (key === CRM_UNASSIGNED_OWNER) return isUnassignedCrmOwner(owner);
  return salesmanKeysMatch(owner, [key]);
}

export function opportunityMatchesOwnerFilter(
  row: { owner?: unknown },
  filter?: string | null,
  scope?: CrmBookScope | null
): boolean {
  const key = parseOwnerFilterParam(filter);
  if (!key) return true;
  if (key !== CRM_UNASSIGNED_OWNER && scope && !crmScopeSeesAll(scope) && !crmScopeAllowsOwner(scope, key)) {
    return false;
  }
  return ownerMatchesFilter(row.owner, key);
}

export function accountMatchesOwnerFilter(
  account: { salesman?: unknown; informCustomerId?: unknown; accountNumber?: unknown },
  filter?: string | null,
  assignedNums?: string[] | null
): boolean {
  const key = parseOwnerFilterParam(filter);
  if (!key) return true;
  if (key === CRM_UNASSIGNED_OWNER) {
    if (rawOwner(account.salesman)) return isUnassignedCrmOwner(account.salesman);
    if (!assignedNums) return isUnassignedCrmOwner(account.salesman);
    const id = account.informCustomerId != null && account.informCustomerId !== ""
      ? account.informCustomerId
      : account.accountNumber;
    if (id == null || id === "") return true;
    return !customerNumsMatch(id, assignedNums);
  }
  if (rawOwner(account.salesman) && salesmanKeysMatch(account.salesman, [key])) return true;
  if (assignedNums) {
    const id = account.informCustomerId != null && account.informCustomerId !== ""
      ? account.informCustomerId
      : account.accountNumber;
    return customerNumsMatch(id, assignedNums);
  }
  return salesmanKeysMatch(account.salesman, [key]);
}

export function quoteMatchesOwnerFilter(
  quote: { salesman?: unknown; custNum?: unknown },
  filter?: string | null,
  assignedNums?: string[] | null
): boolean {
  const key = parseOwnerFilterParam(filter);
  if (!key) return true;
  if (key === CRM_UNASSIGNED_OWNER) {
    if (rawOwner(quote.salesman)) return isUnassignedCrmOwner(quote.salesman);
    if (!assignedNums) return isUnassignedCrmOwner(quote.salesman);
    return !customerNumsMatch(quote.custNum, assignedNums);
  }
  if (rawOwner(quote.salesman) && salesmanKeysMatch(quote.salesman, [key])) return true;
  if (assignedNums) return customerNumsMatch(quote.custNum, assignedNums);
  return salesmanKeysMatch(quote.salesman, [key]);
}

export function appendOwnerParam(params: URLSearchParams, owner?: string | null): void {
  const key = parseOwnerFilterParam(owner);
  if (key) params.set(CRM_OWNER_PARAM, key);
}
