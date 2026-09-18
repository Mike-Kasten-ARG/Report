/**
 * CRM #4 book-of-business scope.
 *
 * Authoritative map: public.crm_user_salesman (user_id, tenant_id, slsman, role).
 * Not crm_user_slsman. Not a second roles/reps table.
 *
 * Roles are book visibility only:
 *   salesperson → own book: nte_so_h.slsman → distinct cust_num
 *   manager → all (same as unrestricted for list filters)
 *   master / session.isMaster → unrestricted
 *
 * Coder 2: copy resolveCrmBookScope(session) onto other CRM list APIs
 * (accounts, contacts, quotes, dash). This PR wires GET /api/crm/opportunities
 * only. Seed + role UI are out of scope. Do not add pay-plan columns, Ask Mike
 * tools, Help copy, or role names beyond these three.
 *
 * Tables live on CRM_DATABASE_URL (owner pack: schema.sql). No FK to BI
 * public.users. Never ALTER NTE_*. App probes and never CREATE.
 *
 * Fail-open until seed: missing crm_user_salesman or no row → unrestricted
 * so LIVE lists do not go empty. session.isMaster is always unrestricted.
 * Missing nte_so_h (GRANT only) also fails open — cannot resolve cust_num.
 */

import { crmTenantMatchers } from "./accountsModel";
import { getCrmSql } from "./db";
import { isCrmSchemaSetupError, probeCrmTable } from "./schemaErrors";

export const CRM_USER_SALESMAN_TABLE = "public.crm_user_salesman";
export const CRM_SO_H_TABLE = "public.nte_so_h";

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

function tenantInSql(columnSql: string, matchers: string[], params: unknown[]): string {
  if (!matchers.length) return "FALSE";
  const placeholders: string[] = [];
  for (let i = 0; i < matchers.length; i++) {
    params.push(matchers[i]);
    placeholders.push("$" + params.length);
  }
  return "TRIM(" + columnSql + "::text) IN (" + placeholders.join(", ") + ")";
}

/**
 * Salesperson book: customer id/cust_num on the existing nte_so_h extract
 * (slsman → distinct cust_num). Never ALTER nte_so_h. Mutates params.
 * Manager/master/unrestricted → TRUE. Assigned salesperson with no slsman → FALSE.
 */
export function crmBookScopeCustNumWhere(
  scope: CrmBookScope | null | undefined,
  customerIdSql: string,
  params: unknown[],
  tenantMatchers: string[]
): string {
  if (isCrmBookUnrestricted(scope)) return "TRUE";
  const codes = crmBookScopeSlsmanCodes(scope);
  if (!codes.length) return "FALSE";
  const slsmanPlaceholders: string[] = [];
  for (let i = 0; i < codes.length; i++) {
    params.push(codes[i]);
    slsmanPlaceholders.push("$" + params.length);
  }
  const tenantSql = tenantInSql("h.tenant_id", tenantMatchers, params);
  return (
    "TRIM(" +
    customerIdSql +
    "::text) IN (" +
    "SELECT DISTINCT TRIM(h.cust_num::text) FROM public.nte_so_h h" +
    " WHERE LOWER(TRIM(h.slsman::text)) IN (" +
    slsmanPlaceholders.join(", ") +
    ") AND " +
    tenantSql +
    ")"
  );
}

/** Copyable slsman IN-list for nte_so_h.slsman itself. */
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

export function customerMatchesBookCustNums(
  custNum: string,
  scope: CrmBookScope | null | undefined,
  custNums: string[]
): boolean {
  if (isCrmBookUnrestricted(scope)) return true;
  if (!crmBookScopeSlsmanCodes(scope).length) return false;
  const needle = textField(custNum).toLowerCase();
  if (!needle) return false;
  for (let i = 0; i < custNums.length; i++) {
    if (textField(custNums[i]).toLowerCase() === needle) return true;
  }
  return false;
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
