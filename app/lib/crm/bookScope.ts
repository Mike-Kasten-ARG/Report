/**
 * CRM #4 book-of-business scope.
 *
 * Coder 2: copy resolveCrmBookScope(session) onto other CRM list APIs
 * (accounts, contacts, quotes, dash). This PR wires GET /api/crm/opportunities
 * only. Seed + role UI are intentionally out of scope.
 *
 * Tables live on CRM_DATABASE_URL (owner pack: schema.sql). No FK to BI
 * public.users. Never ALTER NTE_*. App probes and never CREATE.
 *
 * Fail-open until seed: missing tables or no crm_user_roles row → unrestricted
 * so LIVE lists do not go empty. session.isMaster is always unrestricted.
 */

import { crmTenantMatchers } from "./accountsModel";
import { getCrmSql } from "./db";
import { isCrmSchemaSetupError, probeCrmTable } from "./schemaErrors";

export const CRM_USER_ROLES_TABLE = "public.crm_user_roles";
export const CRM_MANAGER_REPS_TABLE = "public.crm_manager_reps";

export const CRM_BOOK_ROLES = ["salesperson", "manager", "master"] as const;
export type CrmBookRole = (typeof CRM_BOOK_ROLES)[number];
export type CrmBookMode = "unrestricted" | "self" | "team";

export type CrmBookSession = {
  userId?: string | null;
  tenantId?: string | null;
  isMaster?: boolean | null;
};

export type CrmBookPerson = {
  userId: string;
  salesmanCode: string;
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

function uniqueLower(values: string[]): string[] {
  const seen: Record<string, string> = {};
  const out: string[] = [];
  for (let i = 0; i < values.length; i++) {
    const raw = textField(values[i]);
    if (!raw) continue;
    const key = raw.toLowerCase();
    if (seen[key]) continue;
    seen[key] = raw;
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

export function isCrmBookUnrestricted(scope: CrmBookScope | null | undefined): boolean {
  return !scope || scope.mode === "unrestricted";
}

export function crmBookScopeTokens(scope: CrmBookScope | null | undefined): string[] {
  if (!scope) return [];
  const merged = scope.salesmanCodes.concat(scope.userIds);
  const out: string[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < merged.length; i++) {
    const token = textField(merged[i]).toLowerCase();
    if (!token || seen[token]) continue;
    seen[token] = true;
    out.push(token);
  }
  return out;
}

function pushPerson(people: CrmBookPerson[], userId: unknown, salesmanCode: unknown) {
  const id = textField(userId);
  if (!id) return;
  for (let i = 0; i < people.length; i++) {
    if (people[i].userId.toLowerCase() === id.toLowerCase()) {
      if (!people[i].salesmanCode && textField(salesmanCode)) {
        people[i].salesmanCode = textField(salesmanCode);
      }
      return;
    }
  }
  people.push({ userId: id, salesmanCode: textField(salesmanCode) });
}

/** Pure resolver — unit-tested. resolveCrmBookScope loads rows then calls this. */
export function crmBookScopeFromRows(opts: {
  session: CrmBookSession;
  roleRow?: { role?: string | null; salesmanCode?: string | null } | null;
  teamRows?: Array<{ userId?: string | null; salesmanCode?: string | null }> | null;
}): CrmBookScope {
  if (opts.session && opts.session.isMaster) return unrestrictedCrmBookScope("master");
  const role = parseCrmBookRole(opts.roleRow && opts.roleRow.role);
  if (!role) return unrestrictedCrmBookScope(null);
  if (role === "master") return unrestrictedCrmBookScope("master");

  const people: CrmBookPerson[] = [];
  pushPerson(people, opts.session && opts.session.userId, opts.roleRow && opts.roleRow.salesmanCode);
  if (role === "manager") {
    const team = opts.teamRows || [];
    for (let i = 0; i < team.length; i++) {
      pushPerson(people, team[i].userId, team[i].salesmanCode);
    }
  }

  const salesmanCodes: string[] = [];
  const userIds: string[] = [];
  for (let i = 0; i < people.length; i++) {
    userIds.push(people[i].userId);
    if (people[i].salesmanCode) salesmanCodes.push(people[i].salesmanCode);
  }
  return {
    mode: role === "manager" ? "team" : "self",
    role: role,
    salesmanCodes: uniqueLower(salesmanCodes),
    userIds: uniqueLower(userIds),
  };
}

/**
 * Copyable SQL stub. ownerSql must already be a safe identifier
 * (e.g. o."owner"). Mutates params. Unrestricted → TRUE; empty book → FALSE.
 */
export function crmBookScopeOwnerWhere(
  scope: CrmBookScope | null | undefined,
  ownerSql: string,
  params: unknown[]
): string {
  if (isCrmBookUnrestricted(scope)) return "TRUE";
  const tokens = crmBookScopeTokens(scope);
  if (!tokens.length) return "FALSE";
  const placeholders: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    params.push(tokens[i]);
    placeholders.push("$" + params.length);
  }
  return "LOWER(TRIM(" + ownerSql + "::text)) IN (" + placeholders.join(", ") + ")";
}

/** Same IN-list pattern for accounts: probe nte_customer slsman/slmn_* — never ALTER. */
export function crmBookScopeSalesmanWhere(
  scope: CrmBookScope | null | undefined,
  salesmanSql: string,
  params: unknown[]
): string {
  if (isCrmBookUnrestricted(scope)) return "TRUE";
  const codes: string[] = [];
  const raw = scope && scope.salesmanCodes ? scope.salesmanCodes : [];
  for (let i = 0; i < raw.length; i++) {
    const code = textField(raw[i]).toLowerCase();
    if (code) codes.push(code);
  }
  if (!codes.length) return "FALSE";
  const placeholders: string[] = [];
  for (let i = 0; i < codes.length; i++) {
    params.push(codes[i]);
    placeholders.push("$" + params.length);
  }
  return "LOWER(TRIM(" + salesmanSql + "::text)) IN (" + placeholders.join(", ") + ")";
}

export function opportunityMatchesBookScope(
  owner: string,
  scope: CrmBookScope | null | undefined
): boolean {
  if (isCrmBookUnrestricted(scope)) return true;
  const tokens = crmBookScopeTokens(scope);
  if (!tokens.length) return false;
  const needle = textField(owner).toLowerCase();
  if (!needle) return false;
  return tokens.indexOf(needle) >= 0;
}

async function queryRows(sql: any, text: string, params: unknown[] = []): Promise<Record<string, unknown>[]> {
  const result = typeof sql.query === "function" ? await sql.query(text, params) : await sql(text, params);
  if (Array.isArray(result)) return result as Record<string, unknown>[];
  if (result && Array.isArray(result.rows)) return result.rows as Record<string, unknown>[];
  return [];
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

async function loadRoleRow(
  sql: any,
  userId: string,
  matchers: string[]
): Promise<{ role: string; salesmanCode: string } | null> {
  const params: unknown[] = [userId];
  const tenantSql = tenantInSql("tenant_id", matchers, params);
  const rows = await queryRows(
    sql,
    `SELECT role, salesman_code
     FROM public.crm_user_roles
     WHERE TRIM(user_id::text) = TRIM($1)
       AND ${tenantSql}
     LIMIT 1`,
    params
  );
  if (!rows.length) return null;
  return {
    role: textField(rows[0].role),
    salesmanCode: textField(rows[0].salesman_code),
  };
}

async function loadManagerTeam(sql: any, managerUserId: string, matchers: string[]): Promise<CrmBookPerson[]> {
  const params: unknown[] = [managerUserId];
  const tenantSql = tenantInSql("r.tenant_id", matchers, params);
  const rows = await queryRows(
    sql,
    `SELECT r.rep_user_id, ur.salesman_code
     FROM public.crm_manager_reps r
     LEFT JOIN public.crm_user_roles ur
       ON TRIM(ur.user_id::text) = TRIM(r.rep_user_id::text)
      AND TRIM(ur.tenant_id::text) = TRIM(r.tenant_id::text)
     WHERE TRIM(r.manager_user_id::text) = TRIM($1)
       AND ${tenantSql}`,
    params
  );
  const out: CrmBookPerson[] = [];
  for (let i = 0; i < rows.length; i++) {
    pushPerson(out, rows[i].rep_user_id, rows[i].salesman_code);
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
    await probeCrmTable(sql, "crm_user_roles");
    await probeCrmTable(sql, "crm_manager_reps");
  } catch (e: unknown) {
    if (isCrmSchemaSetupError(e)) return unrestrictedCrmBookScope(null);
    throw e;
  }

  try {
    const matchers = crmTenantMatchers(tenantId);
    const roleRow = await loadRoleRow(sql, userId, matchers);
    let teamRows: CrmBookPerson[] = [];
    if (parseCrmBookRole(roleRow && roleRow.role) === "manager") {
      teamRows = await loadManagerTeam(sql, userId, matchers);
    }
    return crmBookScopeFromRows({
      session: session,
      roleRow: roleRow,
      teamRows: teamRows,
    });
  } catch (e: unknown) {
    if (isCrmSchemaSetupError(e)) return unrestrictedCrmBookScope(null);
    throw e;
  }
}
