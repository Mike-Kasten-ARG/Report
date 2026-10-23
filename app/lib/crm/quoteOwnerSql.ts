/**
 * One owner predicate for warehouse quote list SQL and summary SQL.
 * Applied before the list cap. Mirrors quoteMatchesOwnerFilter.
 * Named owner: slsman matches the chip, or slsman is empty and cust_num ∈ assignedNums.
 * Unassigned: slsman empty/unassigned AND cust_num NOT IN assignedNums.
 * Salesman aliases are shared with the TS matcher (canonicalCrmOwnerKey / salesmanKeysMatch).
 */

import { isUnassignedCrmOwner, salesmanKeysMatch } from "../auth/crmAcl";
import { CRM_UNASSIGNED_OWNER, parseOwnerFilterParam } from "./ownerFilters";

/** Canonical chip → Inform slsman spellings used in both TS and SQL. */
export const CRM_OWNER_SLSMAN_ALIASES: Record<string, readonly string[]> = {
  H: ["H", "h"],
  Ct: ["Ct", "CT", "ct"],
  Sb: ["Sb", "SB", "sb"],
};

export const CRM_UNASSIGNED_SLSMAN_ALIASES = ["unassigned", "un-assigned", "none", "n/a", "na"] as const;

export type QuoteOwnerFilter = {
  key: string;
  assignedNums: string[] | null;
};

export type QuoteOwnerRow = {
  salesman?: unknown;
  custNum?: unknown;
};

export function slsmanAliasesForOwner(key: string): string[] {
  const mapped = CRM_OWNER_SLSMAN_ALIASES[key];
  if (mapped && mapped.length) return mapped.slice();
  return key ? [key] : [];
}

function rawSalesman(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

function custInAssigned(custNum: unknown, assignedNums: string[] | null | undefined): boolean {
  if (!assignedNums || !assignedNums.length) return false;
  const needle = rawSalesman(custNum).toLowerCase();
  if (!needle) return false;
  for (let i = 0; i < assignedNums.length; i++) {
    if (String(assignedNums[i] || "").trim().toLowerCase() === needle) return true;
  }
  return false;
}

/** TS twin of warehouseOwnerWhere. Used by quoteMatchesOwnerFilter and tests. */
export function quoteOwnerPredicate(
  quote: QuoteOwnerRow,
  owner?: string | null,
  assignedNums?: string[] | null
): boolean {
  const key = parseOwnerFilterParam(owner);
  if (!key) return true;
  const slsman = rawSalesman(quote.salesman);
  if (key === CRM_UNASSIGNED_OWNER) {
    if (!isUnassignedCrmOwner(slsman)) return false;
    if (!assignedNums || !assignedNums.length) return true;
    return !custInAssigned(quote.custNum, assignedNums);
  }
  if (slsman && salesmanKeysMatch(slsman, slsmanAliasesForOwner(key))) return true;
  if (slsman) return false;
  if (!assignedNums || !assignedNums.length) return false;
  return custInAssigned(quote.custNum, assignedNums);
}

function pushTokenList(params: unknown[], tokens: string[]): string {
  params.push(tokens.join("\u001f"));
  return (
    "SELECT LOWER(TRIM(x)) FROM unnest(string_to_array($" +
    params.length +
    "::text, chr(31))) AS x WHERE NULLIF(TRIM(x), '') IS NOT NULL"
  );
}

function slsmanEmptySql(): string {
  return "NULLIF(TRIM(h.slsman), '') IS NULL";
}

function slsmanUnassignedSql(): string {
  const keys = CRM_UNASSIGNED_SLSMAN_ALIASES.map(function (key) {
    return "'" + key.replace(/'/g, "''") + "'";
  }).join(", ");
  return "(" + slsmanEmptySql() + " OR LOWER(TRIM(h.slsman)) IN (" + keys + "))";
}

function custNumInSql(params: unknown[], nums: string[]): string {
  return "LOWER(TRIM(COALESCE(h.cust_num, ''))) IN (" + pushTokenList(params, nums) + ")";
}

function custNumNotInSql(params: unknown[], nums: string[]): string {
  return (
    "(NULLIF(TRIM(h.cust_num), '') IS NULL OR LOWER(TRIM(h.cust_num)) NOT IN (" +
    pushTokenList(params, nums) +
    "))"
  );
}

/**
 * Owner-chip WHERE fragment. Independent of crmScopeSeesAll so a master
 * session still narrows. Empty owner → TRUE (company-wide).
 */
export function warehouseOwnerWhere(
  owner: string | null | undefined,
  assignedNums: string[] | null | undefined,
  params: unknown[]
): string {
  const key = parseOwnerFilterParam(owner);
  if (!key) return "TRUE";
  const nums = assignedNums && assignedNums.length ? assignedNums : [];
  if (key === CRM_UNASSIGNED_OWNER) {
    if (!nums.length) return slsmanUnassignedSql();
    return "(" + slsmanUnassignedSql() + " AND " + custNumNotInSql(params, nums) + ")";
  }
  const aliases = slsmanAliasesForOwner(key);
  const slsmanMatch = "LOWER(TRIM(COALESCE(h.slsman, ''))) IN (" + pushTokenList(params, aliases) + ")";
  if (!nums.length) return slsmanMatch;
  return "(" + slsmanMatch + " OR (" + slsmanEmptySql() + " AND " + custNumInSql(params, nums) + "))";
}

export function toQuoteOwnerFilter(
  owner?: string | null,
  assignedNums?: string[] | null
): QuoteOwnerFilter | null {
  const key = parseOwnerFilterParam(owner);
  if (!key) return null;
  return { key: key, assignedNums: assignedNums == null ? null : assignedNums };
}
