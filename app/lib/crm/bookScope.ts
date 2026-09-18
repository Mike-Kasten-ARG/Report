/**
 * CRM #4 book-of-business scope.
 *
 * LIVE map: public.crm_user_salesman
 *   user_id → users.id, tenant_id → tenants.id, slsman, role
 *   PK (user_id, tenant_id, slsman) — one row per Inform code.
 *   Sentinel slsman='*' is master (unrestricted).
 * users and nte_customer have no slsman. Do not re-CREATE this table.
 *
 *   salesperson → customers whose latest or dominant SO slsman
 *                 (nte_so_h.slsman → cust_num; fallback invoice / quote)
 *                 matches crm_user_salesman.slsman. Match fact.cust_num to
 *                 nte_customer id / account_number / informCustomerId.
 *   manager     → all (entire tenant CRM book)
 *   master / session.isMaster / slsman='*' → all / unrestricted
 *
 * Coder 2: copy GET /api/crm/accounts onto contacts / opps / quotes / dash.
 * Seed + role UI are out of scope.
 *
 * App probes, never CREATE. Missing map / no row → unrestricted (fail-open).
 * Missing SO/invoice/quote extracts → FALSE for a scoped salesperson.
 */

import { crmTenantMatchers } from "./accountsModel";
import { getCrmSql } from "./db";
import { isCrmSchemaSetupError, probeCrmTable } from "./schemaErrors";

export const CRM_USER_SALESMAN_TABLE = "public.crm_user_salesman";
export const CRM_BOOK_MASTER_SLSMAN = "*";
export const CRM_INVOICE_H_TABLE = "public.nte_invoice_h";
export const CRM_SO_H_TABLE = "public.nte_so_h";
export const CRM_QUOTES_H_TABLE = "public.nte_quotes_h";

export type CrmBookFactSource = {
  table: "nte_invoice_h" | "nte_so_h" | "nte_quotes_h";
  qualified: string;
  dateSql: string;
};

/** SO first (Lead), then invoice, then quote. GRANT only — never ALTER NTE_*. */
export const CRM_BOOK_FACT_SOURCES: CrmBookFactSource[] = [
  { table: "nte_so_h", qualified: CRM_SO_H_TABLE, dateSql: 'h."date"' },
  { table: "nte_invoice_h", qualified: CRM_INVOICE_H_TABLE, dateSql: "h.inv_date" },
  { table: "nte_quotes_h", qualified: CRM_QUOTES_H_TABLE, dateSql: "h.quote_date" },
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

export type CrmBookDocFact = {
  slsman?: string | null;
  date?: string | Date | null;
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

export function isCrmBookMasterSlsman(value: unknown): boolean {
  return textField(value) === CRM_BOOK_MASTER_SLSMAN;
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
    if (!token || token === CRM_BOOK_MASTER_SLSMAN || seen[token]) continue;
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
  let starMaster = false;
  for (let i = 0; i < rows.length; i++) {
    const parsed = parseCrmBookRole(rows[i].role);
    if (parsed === "master") role = "master";
    else if (parsed === "manager" && role !== "master") role = "manager";
    else if (parsed === "salesperson" && !role) role = "salesperson";
    const code = textField(rows[i].slsman);
    if (isCrmBookMasterSlsman(code)) starMaster = true;
    else if (code) slsman.push(code);
  }
  if (starMaster || role === "master") return unrestrictedCrmBookScope("master");
  if (!role) return unrestrictedCrmBookScope(null);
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
 * slsman column IN codes. slsmanSql must already be a safe identifier. Mutates params.
 * Manager / master / unrestricted → TRUE. Assigned salesperson with no slsman → FALSE.
 * Do not point this at nte_customer — that extract has no slsman column.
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

function factSourceOf(source?: CrmBookFactSource | null): CrmBookFactSource {
  const table = source && source.table;
  for (let i = 0; i < CRM_BOOK_FACT_SOURCES.length; i++) {
    if (CRM_BOOK_FACT_SOURCES[i].table === table) return CRM_BOOK_FACT_SOURCES[i];
  }
  return CRM_BOOK_FACT_SOURCES[0];
}

/**
 * Salesperson book: latest OR dominant SO/invoice/quote slsman → cust_num
 * matches nte_customer id / account_number / informCustomerId.
 * Default source is nte_so_h. customerIdSqls are already-safe. GRANT only, never ALTER.
 */
export function crmBookScopeDocCustWhere(
  scope: CrmBookScope | null | undefined,
  customerIdSqls: string[],
  params: unknown[],
  tenantMatchers: string[],
  source?: CrmBookFactSource | null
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
  const fact = factSourceOf(source);
  const tenantSql = tenantInSql("h.tenant_id", tenantMatchers, params);
  const slsmanIn = slsmanPlaceholders.join(", ");
  const live =
    "NULLIF(TRIM(h.cust_num::text), '') IS NOT NULL AND NULLIF(TRIM(h.slsman::text), '') IS NOT NULL AND " +
    tenantSql;
  const latest =
    "SELECT DISTINCT ON (TRIM(h.cust_num::text))" +
    " TRIM(h.cust_num::text) AS cust_num, LOWER(TRIM(h.slsman::text)) AS slsman" +
    " FROM " +
    fact.qualified +
    " h WHERE " +
    live +
    " ORDER BY TRIM(h.cust_num::text), " +
    fact.dateSql +
    " DESC NULLS LAST";
  const dominant =
    "SELECT DISTINCT ON (x.cust_num) x.cust_num, x.slsman FROM (" +
    "SELECT TRIM(h.cust_num::text) AS cust_num, LOWER(TRIM(h.slsman::text)) AS slsman," +
    " COUNT(*) AS n, MAX(" +
    fact.dateSql +
    ") AS last_dt FROM " +
    fact.qualified +
    " h WHERE " +
    live +
    " GROUP BY TRIM(h.cust_num::text), LOWER(TRIM(h.slsman::text))" +
    ") x ORDER BY x.cust_num, x.n DESC, x.last_dt DESC NULLS LAST";
  return (
    "EXISTS (SELECT 1 FROM (" +
    "SELECT latest.cust_num FROM (" +
    latest +
    ") latest WHERE latest.slsman IN (" +
    slsmanIn +
    ") UNION SELECT dominant.cust_num FROM (" +
    dominant +
    ") dominant WHERE dominant.slsman IN (" +
    slsmanIn +
    ")" +
    ") book WHERE book.cust_num IN (" +
    keys.join(", ") +
    "))"
  );
}

export async function pickCrmBookFactSource(sql: any): Promise<CrmBookFactSource | null> {
  for (let i = 0; i < CRM_BOOK_FACT_SOURCES.length; i++) {
    try {
      await probeCrmTable(sql, CRM_BOOK_FACT_SOURCES[i].table);
      return CRM_BOOK_FACT_SOURCES[i];
    } catch {
      // Prefer SO; fall back to invoice, then quote.
    }
  }
  return null;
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

function factTime(value: unknown): number {
  if (value instanceof Date) {
    const t = value.getTime();
    return Number.isFinite(t) ? t : Number.NEGATIVE_INFINITY;
  }
  const raw = textField(value);
  if (!raw) return Number.NEGATIVE_INFINITY;
  const t = Date.parse(raw);
  return Number.isFinite(t) ? t : Number.NEGATIVE_INFINITY;
}

export function latestSlsmanFromFacts(facts: CrmBookDocFact[] | null | undefined): string | null {
  const rows = facts || [];
  let best: string | null = null;
  let bestTime = Number.NEGATIVE_INFINITY;
  let found = false;
  for (let i = 0; i < rows.length; i++) {
    const code = textField(rows[i].slsman).toLowerCase();
    if (!code) continue;
    const t = factTime(rows[i].date);
    if (!found || t > bestTime) {
      best = code;
      bestTime = t;
      found = true;
    }
  }
  return best;
}

export function dominantSlsmanFromFacts(facts: CrmBookDocFact[] | null | undefined): string | null {
  const rows = facts || [];
  const counts: Record<string, { n: number; last: number }> = {};
  const order: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    const code = textField(rows[i].slsman).toLowerCase();
    if (!code) continue;
    if (!counts[code]) {
      counts[code] = { n: 0, last: Number.NEGATIVE_INFINITY };
      order.push(code);
    }
    counts[code].n += 1;
    const t = factTime(rows[i].date);
    if (t > counts[code].last) counts[code].last = t;
  }
  let best: string | null = null;
  let bestN = 0;
  let bestLast = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < order.length; i++) {
    const code = order[i];
    const hit = counts[code];
    if (!best || hit.n > bestN || (hit.n === bestN && hit.last > bestLast)) {
      best = code;
      bestN = hit.n;
      bestLast = hit.last;
    }
  }
  return best;
}

/** True when latest or dominant fact slsman is in the salesperson book. */
export function customerMatchesBookDocs(
  facts: CrmBookDocFact[] | null | undefined,
  scope: CrmBookScope | null | undefined
): boolean {
  if (isCrmBookUnrestricted(scope)) return true;
  const codes = crmBookScopeSlsmanCodes(scope);
  if (!codes.length) return false;
  const latest = latestSlsmanFromFacts(facts);
  if (latest && codes.indexOf(latest) >= 0) return true;
  const dominant = dominantSlsmanFromFacts(facts);
  return !!(dominant && codes.indexOf(dominant) >= 0);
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

async function loadSlsmanRows(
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
    const roleRows = await loadSlsmanRows(sql, userId, matchers);
    return crmBookScopeFromRows({
      session: session,
      roleRows: roleRows,
    });
  } catch (e: unknown) {
    if (isCrmSchemaSetupError(e)) return unrestrictedCrmBookScope(null);
    throw e;
  }
}
