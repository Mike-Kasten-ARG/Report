/**
 * CRM #4 book-of-business scope.
 *
 * Map: public.crm_user_salesman (user_id, tenant_id, slsman, role).
 * User↔slsman only. Manager sees the entire tenant book — no reps map.
 *
 *   salesperson → customers whose existing nte_customer salesman field
 *                 OR invoice header slsman (nte_invoice_h.slsman → cust_num)
 *                 matches crm_user_salesman.slsman. Probe, never ALTER.
 *   manager     → all (entire tenant CRM book — every salesman)
 *   master / session.isMaster → all / unrestricted
 *
 * Coder 2: copy GET /api/crm/accounts onto contacts / opps / quotes / dash.
 * Seed + role UI are out of scope.
 *
 * CRM_DATABASE_URL owner pack: schema.sql. App probes, never CREATE.
 * Missing crm_user_salesman or no row → unrestricted (fail-open until seed).
 */

import { crmTenantMatchers } from "./accountsModel";
import { getCrmSql } from "./db";
import { isCrmSchemaSetupError, probeCrmTable } from "./schemaErrors";

export const CRM_USER_SALESMAN_TABLE = "public.crm_user_salesman";
export const CRM_INVOICE_H_TABLE = "public.nte_invoice_h";

/** Existing nte_customer salesman fields. Probe only — never ADD COLUMN. */
export const NTE_CUSTOMER_SALESMAN_CANDIDATES = [
  "slsman",
  "slsmn",
  "salesman",
  "slmn",
  "slsman_code",
  "salesman_code",
  "slmn_code",
];

export const CRM_BOOK_ROLES = ["salesperson", "manager", "master"] as const;
export type CrmBookRole = (typeof CRM_BOOK_ROLES)[number];
export type CrmBookMode = "unrestricted" | "all" | "self";

export type CrmBookSession = {
  userId?: string | null;
  tenantId?: string | null;
  isMaster?: boolean | null;
};

export type CrmBookScope = {
  mode: CrmBookMode;
  role: CrmBookRole | null;
  salesmanCodes: string[];
  userIds: string[];
};

function textField(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

function uniquePreserving(values: string[]): string[] {
  const seen: Record<string, boolean> = {};
  const out: string[] = [];
  for (let i = 0; i < values.length; i++) {
    const raw = textField(values[i]);
    if (!raw) continue;
    const key = raw.toLowerCase();
    if (seen[key]) continue;
    seen[key] = true;
    out.push(raw);
  }
  return out;
}

export function parseCrmBookRole(value: unknown): CrmBookRole | null {
  const role = textField(value).toLowerCase();
  if (role === "salesperson" || role === "manager" || role === "master") return role;
  return null;
}

export function unrestrictedCrmBookScope(role: CrmBookRole | null = null): CrmBookScope {
  return { mode: "unrestricted", role: role, salesmanCodes: [], userIds: [] };
}

export function allCrmBookScope(role: CrmBookRole | null = "manager"): CrmBookScope {
  return { mode: "all", role: role, salesmanCodes: [], userIds: [] };
}

export function isCrmBookUnrestricted(scope: CrmBookScope | null | undefined): boolean {
  return !scope || scope.mode === "unrestricted" || scope.mode === "all";
}

export function pickCustomerSalesmanColumn(available: Iterable<string>): string | null {
  const have: Record<string, string> = {};
  const iter = Array.from(available);
  for (let i = 0; i < iter.length; i++) {
    const name = textField(iter[i]);
    if (name) have[name.toLowerCase()] = name;
  }
  for (let i = 0; i < NTE_CUSTOMER_SALESMAN_CANDIDATES.length; i++) {
    const hit = have[NTE_CUSTOMER_SALESMAN_CANDIDATES[i]];
    if (hit) return hit;
  }
  return null;
}

export function crmBookScopeSlsmanCodes(scope: CrmBookScope | null | undefined): string[] {
  if (!scope) return [];
  const out: string[] = [];
  const seen: Record<string, boolean> = {};
  const raw = scope.salesmanCodes || [];
  for (let i = 0; i < raw.length; i++) {
    const token = textField(raw[i]).toLowerCase();
    if (!token || seen[token]) continue;
    seen[token] = true;
    out.push(token);
  }
  return out;
}

/** Pure resolver — unit-tested. resolveCrmBookScope loads rows then calls this. */
export function crmBookScopeFromRows(opts: {
  session: CrmBookSession;
  roleRows?: Array<{ role?: string | null; slsman?: string | null }> | null;
}): CrmBookScope {
  if (opts.session && opts.session.isMaster) return unrestrictedCrmBookScope("master");
  const rows = opts.roleRows || [];
  let role: CrmBookRole | null = null;
  const slsman: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    const parsed = parseCrmBookRole(rows[i].role);
    if (parsed && !role) role = parsed;
    const code = textField(rows[i].slsman);
    if (code) slsman.push(code);
  }
  if (!role) return unrestrictedCrmBookScope(null);
  if (role === "master") return unrestrictedCrmBookScope("master");
  if (role === "manager") {
    const all = allCrmBookScope("manager");
    const userId = textField(opts.session && opts.session.userId);
    if (userId) all.userIds = [userId];
    return all;
  }
  const userId = textField(opts.session && opts.session.userId);
  return {
    mode: "self",
    role: "salesperson",
    salesmanCodes: uniquePreserving(slsman),
    userIds: userId ? [userId] : [],
  };
}

/**
 * Salesperson book: existing nte_customer salesman field IN slsman codes.
 * slsmanSql must already be a safe identifier. Mutates params.
 * Manager / master / unrestricted → TRUE. Assigned salesperson with no slsman → FALSE.
 */
export function crmBookScopeSlsmanWhere(
  scope: CrmBookScope | null | undefined,
  slsmanSql: string,
  params: unknown[]
): string {
  if (isCrmBookUnrestricted(scope)) return "TRUE";
  const codes = crmBookScopeSlsmanCodes(scope);
  if (!codes.length) return "FALSE";
  const placeholders: string[] = [];
  for (let i = 0; i < codes.length; i++) {
    params.push(codes[i]);
    placeholders.push("$" + params.length);
  }
  return "LOWER(TRIM(" + slsmanSql + "::text)) IN (" + placeholders.join(", ") + ")";
}

/**
 * Invoice cust salesman: nte_invoice_h.slsman → cust_num (GRANT only, never ALTER).
 * customerIdSqls are already-safe nte_customer id / cust_num expressions.
 */
export function crmBookScopeInvoiceCustWhere(
  scope: CrmBookScope | null | undefined,
  customerIdSqls: string[],
  params: unknown[],
  tenantMatchers: string[]
): string {
  if (isCrmBookUnrestricted(scope)) return "TRUE";
  const codes = crmBookScopeSlsmanCodes(scope);
  if (!codes.length || !customerIdSqls.length) return "FALSE";
  const slsmanPlaceholders: string[] = [];
  for (let i = 0; i < codes.length; i++) {
    params.push(codes[i]);
    slsmanPlaceholders.push("$" + params.length);
  }
  const keys: string[] = [];
  for (let i = 0; i < customerIdSqls.length; i++) {
    keys.push("TRIM(" + customerIdSqls[i] + "::text)");
  }
  const tenantSql = tenantInSql("h.tenant_id", tenantMatchers, params);
  return (
    "EXISTS (SELECT 1 FROM public.nte_invoice_h h" +
    " WHERE LOWER(TRIM(h.slsman::text)) IN (" +
    slsmanPlaceholders.join(", ") +
    ") AND TRIM(h.cust_num::text) IN (" +
    keys.join(", ") +
    ") AND " +
    tenantSql +
    ")"
  );
}

export async function invoiceCustSalesmanAvailable(sql: any): Promise<boolean> {
  try {
    await probeCrmTable(sql, "nte_invoice_h");
    return true;
  } catch {
    return false;
  }
}

export function customerMatchesBookSlsman(
  customerSlsman: string,
  scope: CrmBookScope | null | undefined
): boolean {
  if (isCrmBookUnrestricted(scope)) return true;
  const codes = crmBookScopeSlsmanCodes(scope);
  if (!codes.length) return false;
  const needle = textField(customerSlsman).toLowerCase();
  if (!needle) return false;
  return codes.indexOf(needle) >= 0;
}

function tenantInSql(columnSql: string, matchers: string[], params: unknown[]): string {
  if (!matchers.length) return "FALSE";
  const placeholders: string[] = [];
  for (let i = 0; i < matchers.length; i++) {
    params.push(matchers[i]);
    placeholders.push("$" + params.length);
  }
  return "TRIM(" + columnSql + "::text) IN (" + placeholders.join(", ") + ")";
}

async function queryRows(sql: any, text: string, params: unknown[] = []): Promise<Record<string, unknown>[]> {
  const result = typeof sql.query === "function" ? await sql.query(text, params) : await sql(text, params);
  if (Array.isArray(result)) return result as Record<string, unknown>[];
  if (result && Array.isArray(result.rows)) return result.rows as Record<string, unknown>[];
  return [];
}

async function loadSalesmanRows(
  sql: any,
  userId: string,
  matchers: string[]
): Promise<Array<{ role: string; slsman: string }>> {
  const params: unknown[] = [userId];
  const tenantSql = tenantInSql("tenant_id", matchers, params);
  const rows = await queryRows(
    sql,
    `SELECT role, slsman
     FROM public.crm_user_salesman
     WHERE TRIM(user_id::text) = TRIM($1)
       AND ${tenantSql}`,
    params
  );
  const out: Array<{ role: string; slsman: string }> = [];
  for (let i = 0; i < rows.length; i++) {
    out.push({
      role: textField(rows[i].role),
      slsman: textField(rows[i].slsman),
    });
  }
  return out;
}

export async function resolveCrmBookScope(session: CrmBookSession): Promise<CrmBookScope> {
  if (session && session.isMaster) return unrestrictedCrmBookScope("master");
  const userId = textField(session && session.userId);
  const tenantId = textField(session && session.tenantId);
  if (!userId || !tenantId) return unrestrictedCrmBookScope(null);

  let sql: any;
  try {
    sql = getCrmSql() as any;
  } catch {
    return unrestrictedCrmBookScope(null);
  }

  try {
    await probeCrmTable(sql, "crm_user_salesman");
  } catch (e: unknown) {
    if (isCrmSchemaSetupError(e)) return unrestrictedCrmBookScope(null);
    throw e;
  }

  try {
    const matchers = crmTenantMatchers(tenantId);
    const roleRows = await loadSalesmanRows(sql, userId, matchers);
    return crmBookScopeFromRows({
      session: session,
      roleRows: roleRows,
    });
  } catch (e: unknown) {
    if (isCrmSchemaSetupError(e)) return unrestrictedCrmBookScope(null);
    throw e;
  }
}
