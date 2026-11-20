/**
 * CRM book roles from public.crm_user_salesman (already LIVE on BI DATABASE_URL).
 *
 * - isMaster login or role=master (admin) → all accounts / opps
 * - forced demo login (forceDemo) → manager full book (not Auth.js Master)
 * - role=manager + Inform codes → that team’s books (H, Ct, Sb, …)
 * - role=manager + slsman='*' / no codes → full tenant book
 * - salesperson → assigned accounts (nte_so_h.cust_num + crm_account_assignments) + assigned opps (owner codes)
 * slsman='*' is a book key, not a role. Master only when is_master / role=master.
 * users / nte_customer have no slsman. No NTE_* ALTER. No crm_manager_reps.
 *
 * Coder 5 chrome should import helpers from ./crmAcl (re-exports this module).
 */

import { CRM_YB_COMPANY_TAG, CRM_YB_TENANT_ID } from "../crm/accountsRoutes";

export const CRM_USER_ROLES = ["salesperson", "manager", "master"] as const;

export type CrmUserRole = (typeof CRM_USER_ROLES)[number];

export const DEFAULT_CRM_USER_ROLE: CrmUserRole = "salesperson";

export const MASTER_SLSMAN_WILDCARD = "*";

export const CRM_USER_SALESMAN_TABLE = "public.crm_user_salesman";

export function nteCompanyTagForBook(opts: { companyTag?: string | null; tenantId?: string | null }): string | null {
  const tag = textKey(opts.companyTag).toLowerCase();
  if (tag) return tag;
  const tenantId = textKey(opts.tenantId);
  if (tenantId === CRM_YB_TENANT_ID || tenantId.toLowerCase() === CRM_YB_COMPANY_TAG) return CRM_YB_COMPANY_TAG;
  return null;
}

export type CrmUserSalesmanRow = {
  slsman: string;
  role: CrmUserRole;
};

export type CrmBookScope = {
  role: CrmUserRole;
  /** null = unrestricted. Empty = no codes. */
  salesmanKeys: string[] | null;
  /** null = unrestricted. Empty = no book. Distinct Inform cust_num. */
  customerNums: string[] | null;
};

export function textKey(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

export function normalizeSalesmanKey(value: unknown): string {
  return textKey(value).toLowerCase();
}

export function isCrmUserRole(value: string): value is CrmUserRole {
  for (let i = 0; i < CRM_USER_ROLES.length; i++) {
    if (CRM_USER_ROLES[i] === value) return true;
  }
  return false;
}

export function parseCrmUserRole(value: unknown, fallback: CrmUserRole = DEFAULT_CRM_USER_ROLE): CrmUserRole {
  const role = normalizeSalesmanKey(value);
  if (isCrmUserRole(role)) return role;
  return fallback;
}

export function uniqueSalesmanKeys(values: unknown): string[] {
  const raw = Array.isArray(values) ? values : values == null || values === "" ? [] : [values];
  const out: string[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < raw.length; i++) {
    const key = textKey(raw[i]);
    const norm = normalizeSalesmanKey(key);
    if (!norm || seen[norm]) continue;
    seen[norm] = true;
    out.push(key);
  }
  return out;
}

export function salesmanKeysMatch(value: unknown, keys: string[] | null | undefined): boolean {
  if (keys == null) return true;
  const needle = normalizeSalesmanKey(value);
  if (!needle) return false;
  for (let i = 0; i < keys.length; i++) {
    if (normalizeSalesmanKey(keys[i]) === needle) return true;
  }
  return false;
}

export function customerNumsMatch(value: unknown, nums: string[] | null | undefined): boolean {
  if (nums == null) return true;
  const needle = normalizeSalesmanKey(value);
  if (!needle) return false;
  for (let i = 0; i < nums.length; i++) {
    if (normalizeSalesmanKey(nums[i]) === needle) return true;
  }
  return false;
}

export function crmScopeSeesAll(scope?: CrmBookScope | null): boolean {
  if (!scope) return true;
  if (scope.role === "master") return true;
  if (scope.role === "manager" && scope.salesmanKeys == null && scope.customerNums == null) return true;
  return scope.customerNums == null && scope.salesmanKeys == null;
}

/** Product-gated CRM users (salesperson / manager / admin) — not login-isMaster alone. */
export function canAccessCrmBook(scope?: Pick<CrmBookScope, "role"> | null): boolean {
  return !!scope && isCrmUserRole(scope.role);
}

/** Ask Mike CRM + Predict — same book roles as live lists. */
export function canUseCrmAsk(scope?: Pick<CrmBookScope, "role"> | null): boolean {
  return canAccessCrmBook(scope);
}

/** Actor id + label for authenticated CRM writes. Never invent "master" for a named user. */
export function crmAuthenticatedActor(opts?: {
  userId?: string | null;
  username?: string | null;
  name?: string | null;
}): { actorId: string; actorLabel: string } {
  const actorId = textKey(opts && opts.userId);
  const actorLabel = textKey(opts && opts.username) || textKey(opts && opts.name) || actorId;
  return { actorId: actorId, actorLabel: actorLabel };
}

const CRM_ACTOR_LABEL_COLUMNS = ["created_by", "createdby", "actor_label", "actor"];
const CRM_ACTOR_ID_COLUMNS = ["created_by_id", "actor_id", "actor_user_id"];

/**
 * Probe-only actor columns for CRM record inserts. Writes the display name to
 * created_by (or alias) and the user id to created_by_id when that column exists.
 * Does not ALTER. Never writes a name into an id column when userId is present.
 */
export function crmRecordActorWrites(
  available: Iterable<string>,
  actor?: { userId?: string | null; username?: string | null; name?: string | null; actorId?: string | null; actorLabel?: string | null }
): { column: string; value: string }[] {
  const resolved = crmAuthenticatedActor({
    userId: actor && (actor.userId != null ? actor.userId : actor.actorId),
    username: actor && (actor.username != null ? actor.username : actor.actorLabel),
    name: actor && actor.name,
  });
  const have = new Set<string>();
  const names = available == null ? [] : Array.from(available);
  for (let i = 0; i < names.length; i++) {
    const name = textKey(names[i]).toLowerCase();
    if (name) have.add(name);
  }
  let labelCol = "";
  for (let i = 0; i < CRM_ACTOR_LABEL_COLUMNS.length; i++) {
    if (have.has(CRM_ACTOR_LABEL_COLUMNS[i])) {
      labelCol = CRM_ACTOR_LABEL_COLUMNS[i];
      break;
    }
  }
  let idCol = "";
  for (let i = 0; i < CRM_ACTOR_ID_COLUMNS.length; i++) {
    if (have.has(CRM_ACTOR_ID_COLUMNS[i])) {
      idCol = CRM_ACTOR_ID_COLUMNS[i];
      break;
    }
  }
  const out: { column: string; value: string }[] = [];
  if (labelCol && resolved.actorLabel) out.push({ column: labelCol, value: resolved.actorLabel });
  if (idCol && idCol !== labelCol && resolved.actorId) out.push({ column: idCol, value: resolved.actorId });
  if (!labelCol && idCol && !resolved.actorId && resolved.actorLabel) {
    out.push({ column: idCol, value: resolved.actorLabel });
  }
  return out;
}

const UNASSIGNED_OWNER_KEYS = ["unassigned", "un-assigned", "none", "n/a", "na"];

export function isUnassignedCrmOwner(value: unknown): boolean {
  const key = normalizeSalesmanKey(value);
  if (!key) return true;
  for (let i = 0; i < UNASSIGNED_OWNER_KEYS.length; i++) {
    if (key === UNASSIGNED_OWNER_KEYS[i]) return true;
  }
  return false;
}

/** Opportunity owner codes (H, Ct, Sb) match the signed-in book. Unassigned is not a team code. */
export function crmScopeAllowsOwner(scope: CrmBookScope | null | undefined, owner: unknown): boolean {
  if (crmScopeSeesAll(scope)) return true;
  if (isUnassignedCrmOwner(owner)) return false;
  return salesmanKeysMatch(owner, scope && scope.salesmanKeys);
}

/** Assigned opportunity = in-book customer and/or in-book owner (H / Ct / Sb). */
export function crmScopeAllowsOpportunity(
  scope: CrmBookScope | null | undefined,
  opts?: { custNum?: unknown; owner?: unknown; nteCustomerId?: unknown }
): boolean {
  if (crmScopeSeesAll(scope)) return true;
  const customer = opts && (opts.custNum != null && opts.custNum !== "" ? opts.custNum : opts.nteCustomerId);
  if (customer != null && customer !== "" && crmScopeAllowsCustomer(scope, customer)) return true;
  return crmScopeAllowsOwner(scope, opts && opts.owner);
}

/** Filter the full loaded book before dash totals. Display caps come later. */
export function scopeCrmOpportunities<T extends { owner?: unknown; nteCustomerId?: unknown }>(
  opportunities: T[] | null | undefined,
  scope?: CrmBookScope | null
): T[] {
  const list = Array.isArray(opportunities) ? opportunities : [];
  if (!scope || crmScopeSeesAll(scope)) return list.slice();
  const out: T[] = [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    if (
      crmScopeAllowsOpportunity(scope, {
        owner: row.owner,
        nteCustomerId: row.nteCustomerId,
        custNum: row.nteCustomerId,
      })
    ) {
      out.push(row);
    }
  }
  return out;
}

/** Whole-team inactivity list — manager + master only. Salespeople stay on their own book. */
export function canViewCrmManagerExceptions(scope?: Pick<CrmBookScope, "role"> | null): boolean {
  return !!scope && (scope.role === "manager" || scope.role === "master");
}

/** Master, manager, and salesperson may edit CRM contact email / phone / job title. */
export function canEditCrmContactDetails(opts?: {
  isMaster?: boolean;
  role?: string | null;
}): boolean {
  if (opts && opts.isMaster) return true;
  const role = parseCrmUserRole(opts && opts.role);
  return role === "master" || role === "manager" || role === "salesperson";
}

export function crmScopeAllowsCustomer(scope: CrmBookScope | null | undefined, custNum: unknown): boolean {
  if (crmScopeSeesAll(scope)) return true;
  return customerNumsMatch(custNum, scope && scope.customerNums);
}

export function isMasterSlsmanWildcard(value: unknown): boolean {
  return textKey(value) === MASTER_SLSMAN_WILDCARD;
}

/** Pure resolver from crm_user_salesman rows. customerNums filled by the store via nte_so_h + crm_account_assignments. */
export function resolveCrmBookScope(opts: {
  isMaster?: boolean;
  /** Forced customer-demo login — full tenant book, manager (not Master admin). */
  forceDemo?: boolean;
  rows?: Array<{ slsman?: unknown; role?: unknown }> | null;
}): Omit<CrmBookScope, "customerNums"> & { customerNums?: string[] | null } {
  if (opts.isMaster) {
    return { role: "master", salesmanKeys: null, customerNums: null };
  }
  if (opts.forceDemo) {
    return { role: "manager", salesmanKeys: null, customerNums: null };
  }
  const rows = Array.isArray(opts.rows) ? opts.rows : [];
  let role: CrmUserRole = DEFAULT_CRM_USER_ROLE;
  const codes: unknown[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const rowRole = parseCrmUserRole(row.role);
    if (rowRole === "master") {
      return { role: "master", salesmanKeys: null, customerNums: null };
    }
    if (rowRole === "manager") role = "manager";
    const slsman = textKey(row.slsman);
    // Wildcard is a book marker, not a Master promotion and not an Inform code.
    if (slsman && !isMasterSlsmanWildcard(slsman)) codes.push(slsman);
  }
  if (role === "manager") {
    const teamKeys = uniqueSalesmanKeys(codes);
    if (!teamKeys.length) {
      return { role: "manager", salesmanKeys: null, customerNums: null };
    }
    return { role: "manager", salesmanKeys: teamKeys };
  }
  return {
    role: "salesperson",
    salesmanKeys: uniqueSalesmanKeys(codes),
  };
}

export function serializeCrmBookScope(scope: CrmBookScope) {
  const all = crmScopeSeesAll(scope);
  return {
    role: scope.role,
    salesmanKeys: all ? null : scope.salesmanKeys,
    customerCount: all ? null : (scope.customerNums ? scope.customerNums.length : 0),
    mode: all ? "all" : scope.role === "manager" ? "team" : "own",
  };
}

export type CrmBookModeBadge = {
  role: CrmUserRole;
  label: string;
  title: string;
};

function compactSalesmanCodes(keys: string[] | null | undefined): string {
  const codes = uniqueSalesmanKeys(keys || []);
  return codes.join("+");
}

/** Header copy from the same CrmBookScope live lists use. */
export function crmBookModeBadge(
  scope?: Pick<CrmBookScope, "role" | "salesmanKeys"> | null,
  opts?: { isMaster?: boolean }
): CrmBookModeBadge {
  const role = scope && isCrmUserRole(scope.role) ? scope.role : DEFAULT_CRM_USER_ROLE;
  if (role === "master") {
    if (opts && opts.isMaster) {
      return { role: "master", label: "Master · all", title: "Master book — all accounts in this tenant" };
    }
    return { role: "master", label: "Admin · all", title: "Admin book — all accounts in this tenant" };
  }
  if (role === "manager") {
    const codes = compactSalesmanCodes(scope && scope.salesmanKeys);
    if (codes) {
      return {
        role: "manager",
        label: "Manager · " + codes,
        title: "Manager book — team codes " + codes.replace(/\+/g, ", "),
      };
    }
    return { role: "manager", label: "Manager · full book", title: "Manager book — full tenant book" };
  }
  const codes = compactSalesmanCodes(scope && scope.salesmanKeys);
  if (codes) {
    return {
      role: "salesperson",
      label: "Salesperson · " + codes,
      title: "Salesperson book — " + codes.replace(/\+/g, ", "),
    };
  }
  return { role: "salesperson", label: "Salesperson", title: "Salesperson book — scoped" };
}

/** Unit-separator list for SQL IN (...). null = no restriction. */
export function salesmanKeysSqlList(keys: string[] | null | undefined): string | null {
  if (keys == null) return null;
  if (!keys.length) return "\u001f";
  return keys.join("\u001f");
}
