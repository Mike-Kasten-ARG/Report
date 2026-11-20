/**
 * CRM quote → order truth. Read warehouse tables on CRM_DATABASE_URL.
 * Lead SQL pattern: TRIM(tenant_id), join existing nte_customer on cust_num,
 * probe SELECT, never CREATE / ALTER NTE_*.
 *
 * Source (Hermes Lead map):
 *   nte_quotes_h.order_num = quote #
 *   nte_quotes_d on tenant_id + order_num
 *   nte_quotes_converted.quote_num → SO order_num (entry_date MM/DD/YYYY)
 *   nte_so_h / nte_so_d read-only booked SO
 * Ignore empty uuid quotes_header / quotes_converted / quotes_detail.
 */

import { NY_TODAY_SQL } from "../years";
import { TenantAuthError } from "../auth/sessionTenant";
import { crmScopeSeesAll, type CrmBookScope } from "../auth/crmRoles";
import { EMPTY_TENANT_SCOPE } from "../tenant-scope";
import { requireNteTenantMatchers } from "./accountsModel";
import { warehouseOwnerWhere } from "./quoteOwnerSql";
import { getCrmSql } from "./db";
import { crmAccountHref } from "./accountsRoutes";
import { crmOpportunityAccountHref } from "./opportunityRoutes";
import { parseAmount, textField, type CrmQuote } from "./opportunityModel";
import { crmTableSetupError, isCrmSchemaSetupError, requireCrmTable, wrapCrmDb } from "./schemaErrors";
import { buildQuoteConversionIntel, emptyWarehouseQuoteSummary } from "./quoteConversion";
import {
  CRM_WAREHOUSE_QUOTES_CONVERTED,
  CRM_WAREHOUSE_QUOTES_D,
  CRM_WAREHOUSE_QUOTES_H,
  CRM_WAREHOUSE_SO_D,
  CRM_WAREHOUSE_SO_H,
  emptyQuoteDollars,
  mapQuoteDollars,
  mapQuoteLine,
  mapWarehouseQuote,
  parseInformDate,
  parseQuoteStatusFilter,
  warehouseQuoteMatchesQuery,
  type CrmBookedSo,
  type CrmQuoteLine,
  type CrmQuoteStatus,
  type CrmWarehouseQuote,
  type CrmWarehouseQuoteDetail,
  type CrmWarehouseQuoteSummary,
} from "./quoteTruthModel";

export type { CrmBookedSo, CrmQuoteLine, CrmWarehouseQuote, CrmWarehouseQuoteDetail, CrmWarehouseQuoteSummary };
export {
  CRM_WAREHOUSE_QUOTES_CONVERTED,
  CRM_WAREHOUSE_QUOTES_D,
  CRM_WAREHOUSE_QUOTES_H,
  CRM_WAREHOUSE_SO_D,
  CRM_WAREHOUSE_SO_H,
  deriveQuoteStatus,
} from "./quoteTruthModel";

type CustomerJoin = {
  id: string;
  name: string;
  accountNumber: string | null;
  informCustomerId: string | null;
  tenantId: string | null;
};

type ScopedCustomerJoin = CustomerJoin & { tenantId: string };

const CUST_ID = ["id", "nte_customer_id", "customer_id"];
const CUST_NAME = ["name", "customer_name", "cust_name", "cust_nm"];
const CUST_NUM = ["inform_customer_id", "inform_cust_id", "cust_num", "account_number", "account_no"];
const CUST_ACCT = ["account_number", "account_no", "acct_num", "cust_num"];
const CUST_INFORM = ["inform_customer_id", "inform_cust_id", "cust_num"];
const CUST_TENANT = ["tenant_id"];

let cachedCustomerJoin: CustomerJoin | null | undefined;
let warnedMissingCustomerTenant = false;

function warnMissingCustomerTenantOnce() {
  if (warnedMissingCustomerTenant) return;
  warnedMissingCustomerTenant = true;
  console.warn("[quoteTruth] nte_customer has no tenant column; skipping customer join");
}

/** Join only when nte_customer can be tenant-scoped. Missing tenant → no unscoped DISTINCT ON. */
function scopedCustomerJoin(cust: CustomerJoin | null): ScopedCustomerJoin | null {
  if (!cust) return null;
  if (!cust.tenantId) {
    warnMissingCustomerTenantOnce();
    return null;
  }
  return cust as ScopedCustomerJoin;
}

/** Same gate as the join: tenant column plus a cust_num/account key. */
function usableCustomerJoin(cust: CustomerJoin | null): ScopedCustomerJoin | null {
  const scoped = scopedCustomerJoin(cust);
  if (!scoped) return null;
  if (!(scoped.informCustomerId || scoped.accountNumber)) return null;
  return scoped;
}

/** Test hook: reset the customer-join cache and the once-per-process warning. */
export function resetQuoteTruthCustomerJoinForTests() {
  cachedCustomerJoin = undefined;
  warnedMissingCustomerTenant = false;
}

function ident(name: string): string {
  if (!/^[A-Za-z0-9_#.]+$/.test(name)) {
    throw new Error("Invalid CRM column");
  }
  return '"' + name.replace(/"/g, '""') + '"';
}

function pickColumn(available: Set<string>, candidates: string[]): string | null {
  for (let i = 0; i < candidates.length; i++) {
    if (available.has(candidates[i])) return candidates[i];
  }
  return null;
}

async function queryRows(sql: any, text: string, params: unknown[] = []): Promise<Record<string, unknown>[]> {
  try {
    const result = typeof sql.query === "function" ? await sql.query(text, params) : await sql(text, params);
    if (Array.isArray(result)) return result as Record<string, unknown>[];
    if (result && Array.isArray(result.rows)) return result.rows as Record<string, unknown>[];
    return [];
  } catch (e: unknown) {
    if (!isCrmSchemaSetupError(e)) throw e;
    const lower = text.toLowerCase();
    const table =
      lower.indexOf("nte_quotes_converted") >= 0
        ? CRM_WAREHOUSE_QUOTES_CONVERTED
        : lower.indexOf("nte_quotes_d") >= 0
          ? CRM_WAREHOUSE_QUOTES_D
          : lower.indexOf("nte_so_d") >= 0
            ? CRM_WAREHOUSE_SO_D
            : lower.indexOf("nte_so_h") >= 0
              ? CRM_WAREHOUSE_SO_H
              : lower.indexOf("nte_customer") >= 0
                ? "public.nte_customer"
                : CRM_WAREHOUSE_QUOTES_H;
    throw new Error(
      crmTableSetupError({
        table: table,
        privileges: "SELECT",
        error: e,
        inform: true,
      })
    );
  }
}

async function loadTableColumns(sql: any, tableName: string): Promise<Set<string>> {
  const rows = await queryRows(
    sql,
    `SELECT column_name
     FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = $1
     ORDER BY ordinal_position`,
    [tableName]
  );
  const available = new Set<string>();
  for (let i = 0; i < rows.length; i++) {
    const name = textField(rows[i].column_name);
    if (name) available.add(name);
  }
  return available;
}

async function loadCustomerJoin(sql: any): Promise<CustomerJoin | null> {
  if (cachedCustomerJoin !== undefined) return cachedCustomerJoin;
  const available = await loadTableColumns(sql, "nte_customer");
  if (!available.size) {
    await requireCrmTable(sql, "nte_customer", "SELECT", { inform: true });
    cachedCustomerJoin = null;
    return null;
  }
  const id = pickColumn(available, CUST_ID);
  const name = pickColumn(available, CUST_NAME);
  if (!id || !name) {
    cachedCustomerJoin = null;
    return null;
  }
  cachedCustomerJoin = {
    id: id,
    name: name,
    accountNumber: pickColumn(available, CUST_ACCT),
    informCustomerId: pickColumn(available, CUST_INFORM) || pickColumn(available, CUST_NUM),
    tenantId: pickColumn(available, CUST_TENANT),
  };
  return cachedCustomerJoin;
}

function tenantIn(columnSql: string, matchers: string[], params: unknown[]): string {
  if (!matchers.length) throw new TenantAuthError(403, EMPTY_TENANT_SCOPE);
  const placeholders: string[] = [];
  for (let i = 0; i < matchers.length; i++) {
    params.push(matchers[i]);
    placeholders.push("$" + params.length);
  }
  return "TRIM(" + columnSql + "::text) IN (" + placeholders.join(", ") + ")";
}

function moneySql(column: string, alias: string): string {
  return (
    "NULLIF(REPLACE(REPLACE(TRIM(h." +
    ident(column) +
    "::text), ',', ''), ' ', ''), '')::numeric AS " +
    ident(alias)
  );
}

export function quoteHeaderSelect(cust: CustomerJoin | null): string {
  const scoped = usableCustomerJoin(cust);
  const accountName = scoped
    ? "COALESCE(NULLIF(TRIM(c." + ident(scoped.name) + "::text), ''), NULLIF(TRIM(h.cust_name), ''), NULLIF(TRIM(h.name), ''), NULLIF(TRIM(h.cust_num), '')) AS account_name"
    : "COALESCE(NULLIF(TRIM(h.cust_name), ''), NULLIF(TRIM(h.name), ''), NULLIF(TRIM(h.cust_num), '')) AS account_name";
  const customerId = scoped
    ? "c." + ident(scoped.id) + "::text AS nte_customer_id"
    : "NULL::text AS nte_customer_id";
  return [
    "NULLIF(TRIM(h.order_num), '') AS quote_number",
    "NULLIF(TRIM(h.order_num), '') AS id",
    "NULLIF(TRIM(h.cust_num), '') AS cust_num",
    "NULLIF(TRIM(h.cust_name), '') AS cust_name",
    "NULLIF(TRIM(h.name), '') AS name",
    "NULLIF(TRIM(h.all_status), '') AS all_status",
    "NULLIF(TRIM(h.slsman), '') AS salesman",
    "NULLIF(TRIM(h.quote_date), '') AS quote_date",
    "NULLIF(TRIM(h.exp_date), '') AS exp_date",
    moneySql("ord_val", "ord_val"),
    moneySql("mdse_tot", "mdse_tot"),
    moneySql("cost_tot", "cost_tot"),
    moneySql("gp", "gp"),
    moneySql("tax_amt", "tax_amt"),
    moneySql("freight", "freight"),
    moneySql("misc_charge_amt", "misc_charge_amt"),
    "conv.quote_num IS NOT NULL AS converted",
    "conv.so_order_num",
    "conv.entry_date AS converted_entry_date",
    customerId,
    accountName,
  ].join(",\n        ");
}

function convertedJoin(matchers: string[], params: unknown[]): string {
  const where = tenantIn("c.tenant_id", matchers, params);
  return (
    " LEFT JOIN (" +
    "SELECT DISTINCT ON (TRIM(c.tenant_id), NULLIF(TRIM(c.quote_num), ''))" +
    " TRIM(c.tenant_id) AS tenant_id," +
    " NULLIF(TRIM(c.quote_num), '') AS quote_num," +
    " NULLIF(TRIM(c.order_num), '') AS so_order_num," +
    " NULLIF(TRIM(c.entry_date), '') AS entry_date" +
    " FROM public.nte_quotes_converted c" +
    " WHERE NULLIF(TRIM(c.quote_num), '') IS NOT NULL AND " +
    where +
    " ORDER BY TRIM(c.tenant_id), NULLIF(TRIM(c.quote_num), ''), c.loaded_at DESC NULLS LAST, c.entry_date DESC NULLS LAST" +
    ") conv ON conv.quote_num = NULLIF(TRIM(h.order_num), '')"
  );
}

export function customerJoinSql(cust: CustomerJoin | null, matchers: string[], params: unknown[]): string {
  const scoped = usableCustomerJoin(cust);
  if (!scoped) return "";
  const joinKey = scoped.informCustomerId || scoped.accountNumber;
  if (!joinKey) return "";
  if (!matchers.length) throw new TenantAuthError(403, EMPTY_TENANT_SCOPE);
  const tenantCol = scoped.tenantId;
  const tenant = " WHERE " + tenantIn("c." + ident(tenantCol), matchers, params);
  // 1:1 hash join on TRIM(cust_num). The previous OR-equality LEFT JOIN nested-looped
  // every quote against every customer (~12k × ~4k) and timed the RSC out to a blank page.
  // Fail closed: never emit this DISTINCT ON without the tenant WHERE — a matching
  // cust_num in another tenant must not attach.
  return (
    " LEFT JOIN (" +
    "SELECT DISTINCT ON (LOWER(TRIM(c." +
    ident(joinKey) +
    "::text)))" +
    " LOWER(TRIM(c." +
    ident(joinKey) +
    "::text)) AS cust_key," +
    " c." +
    ident(scoped.id) +
    "," +
    " c." +
    ident(scoped.name) +
    " FROM public.nte_customer c" +
    tenant +
    " ORDER BY LOWER(TRIM(c." +
    ident(joinKey) +
    "::text)), c." +
    ident(scoped.id) +
    ") c ON c.cust_key = LOWER(TRIM(h.cust_num))"
  );
}

/** Deprecated alias of NY_TODAY_SQL. Shared NY calendar helper — not session UTC date. */
export const CRM_QUOTE_TODAY_SQL = NY_TODAY_SQL;

export function statusSql(todaySql?: string): string {
  const today = todaySql || NY_TODAY_SQL;
  const exp = informDateSql("h.exp_date");
  return (
    "CASE" +
    " WHEN conv.quote_num IS NOT NULL THEN 'converted'" +
    " WHEN " +
    exp +
    " IS NOT NULL AND " +
    exp +
    " < " +
    today +
    " THEN 'expired'" +
    " ELSE 'open'" +
    " END"
  );
}

function searchSql(q: string, params: unknown[]): string {
  const needle = textField(q).toLowerCase();
  if (!needle) return "TRUE";
  params.push("%" + needle + "%");
  const p = "$" + params.length;
  return (
    "(LOWER(COALESCE(NULLIF(TRIM(h.order_num), ''), '')) LIKE " +
    p +
    " OR LOWER(COALESCE(NULLIF(TRIM(h.cust_num), ''), '')) LIKE " +
    p +
    " OR LOWER(COALESCE(NULLIF(TRIM(h.cust_name), ''), '')) LIKE " +
    p +
    " OR LOWER(COALESCE(NULLIF(TRIM(h.name), ''), '')) LIKE " +
    p +
    " OR LOWER(COALESCE(conv.so_order_num, '')) LIKE " +
    p +
    ")"
  );
}

function custNumInAssigned(params: unknown[], nums: string[]): string {
  params.push(nums.join("\u001f"));
  return (
    "LOWER(TRIM(COALESCE(h.cust_num, ''))) IN (" +
    "SELECT LOWER(TRIM(x)) FROM unnest(string_to_array($" +
    params.length +
    "::text, chr(31))) AS x WHERE NULLIF(TRIM(x), '') IS NOT NULL)"
  );
}

/** Signed-in book only. Owner chip is warehouseOwnerWhere — do not fold it in here. */
function warehouseBookWhere(scope: CrmBookScope | null | undefined, params: unknown[]): string {
  if (crmScopeSeesAll(scope)) return "TRUE";
  const nums = scope && scope.customerNums ? scope.customerNums : [];
  if (!nums.length) return "FALSE";
  return custNumInAssigned(params, nums);
}

/** Book scope AND owner chip, owner applied before the list LIMIT. */
function warehouseQuoteWhere(
  scope: CrmBookScope | null | undefined,
  owner: string | null | undefined,
  assignedNums: string[] | null | undefined,
  params: unknown[]
): string {
  return warehouseBookWhere(scope, params) + " AND " + warehouseOwnerWhere(owner, assignedNums, params);
}

async function ensureQuoteTables(sql: any): Promise<void> {
  await requireCrmTable(sql, "nte_quotes_h", "SELECT", { inform: true });
  await requireCrmTable(sql, "nte_quotes_converted", "SELECT", { inform: true });
}

export function asCrmQuote(row: CrmWarehouseQuote): CrmQuote {
  const dollars = row.dollars;
  return {
    id: row.id,
    opportunityId: row.opportunityId,
    nteCustomerId: row.nteCustomerId,
    accountName: row.accountName,
    accountHref: row.accountHref || crmOpportunityAccountHref(row.nteCustomerId),
    opportunityName: row.opportunityName,
    opportunityHref: row.opportunityHref,
    quoteNumber: row.quoteNumber,
    name: row.name,
    amount: row.amount,
    status: row.status,
    validUntil: row.validUntil,
    notes: row.notes,
    createdAt: row.createdAt,
    href: row.href,
    custNum: row.custNum,
    salesman: row.salesman,
    quoteDate: row.quoteDate,
    allStatus: row.allStatus,
    converted: row.converted,
    soOrderNum: row.soOrderNum,
    soHref: row.soHref,
    convertedEntryDate: row.convertedEntryDate,
    soAmount: row.soAmount,
    daysToConvert: row.daysToConvert,
    dollars: dollars
      ? {
          ordVal: dollars.ordVal,
          mdseTot: dollars.mdseTot,
          costTot: dollars.costTot,
          gp: dollars.gp,
          taxAmt: dollars.taxAmt,
          freight: dollars.freight,
          miscChargeAmt: dollars.miscChargeAmt,
        }
      : undefined,
    sourceTable: row.sourceTable,
  };
}

function quoteAmountSql(): string {
  return "NULLIF(REPLACE(REPLACE(TRIM(h.ord_val::text), ',', ''), ' ', ''), '')::numeric";
}

/** Last calendar day of year/month. Call only after year >= 1 and month is 1–12. */
function lastDayOfMonthSql(yearSql: string, monthSql: string): string {
  return (
    "EXTRACT(DAY FROM (date_trunc('month', make_date((" +
    yearSql +
    ")::int, (" +
    monthSql +
    ")::int, 1)) + interval '1 month - 1 day'))"
  );
}

/**
 * Inform quote / conversion dates are text, usually MM/DD/YYYY.
 * Shared with parseInformDate: only MM/DD/YYYY, MM/DD/YY (2000+YY), or
 * ISO YYYY-MM-DD with year >= 1. Hyphen MDY (12-31-99), 5-digit MDY
 * (01/01/10000), and other junk are ELSE NULL (open). ISO years 0001–0099
 * stay year N (0050-01-01), not the JS Date.UTC 1900s mapping.
 * Guard regex + year >= 1 + day-of-month before to_date / ::date / make_date
 * so invalid MDY/ISO (year 0000, Feb 31, month 13) is NULL instead of throwing.
 * Two-digit years rewrite to 2000+YY and reuse the 4-digit to_date path
 * (same last-day guard). Do not make_date(y,m,d) on the YY arm — PGlite
 * evaluates that THEN even when the day is invalid (02/29/01 throws).
 * Same fail-open as JS parseInformDate and BI Quotes (missing date → not expired).
 */
function informDateSql(expr: string): string {
  const trimmed = "NULLIF(TRIM(" + expr + "::text), '')";
  const iso = "SUBSTRING(" + trimmed + " FROM 1 FOR 10)";
  const isoYear = "SUBSTRING(" + iso + " FROM 1 FOR 4)";
  const isoMonth = "SUBSTRING(" + iso + " FROM 6 FOR 2)";
  const isoDay = "SUBSTRING(" + iso + " FROM 9 FOR 2)";
  const mdyMonth = "split_part(" + trimmed + ", '/', 1)";
  const mdyDay = "split_part(" + trimmed + ", '/', 2)";
  const mdyYear4 = "split_part(" + trimmed + ", '/', 3)";
  const mdyYear2 = "'20' || split_part(" + trimmed + ", '/', 3)";
  return (
    "(CASE" +
    " WHEN " +
    trimmed +
    " IS NULL THEN NULL" +
    " WHEN " +
    trimmed +
    " ~ '^\\d{4}-\\d{2}-\\d{2}' AND " +
    iso +
    " ~ '^\\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01])$' THEN CASE" +
    " WHEN (" +
    isoYear +
    ")::int >= 1 THEN CASE" +
    " WHEN (" +
    isoDay +
    ")::int <= " +
    lastDayOfMonthSql(isoYear, isoMonth) +
    " THEN " +
    iso +
    "::date ELSE NULL END ELSE NULL END" +
    " WHEN " +
    trimmed +
    " ~ '^(0?[1-9]|1[0-2])/(0?[1-9]|[12]\\d|3[01])/\\d{4}$' THEN CASE" +
    " WHEN (" +
    mdyYear4 +
    ")::int >= 1 THEN CASE" +
    " WHEN (" +
    mdyDay +
    ")::int <= " +
    lastDayOfMonthSql(mdyYear4, mdyMonth) +
    " THEN to_date(NULLIF(TRIM(" +
    expr +
    "::text), ''), 'MM/DD/YYYY') ELSE NULL END ELSE NULL END" +
    " WHEN " +
    trimmed +
    " ~ '^(0?[1-9]|1[0-2])/(0?[1-9]|[12]\\d|3[01])/\\d{2}$' THEN CASE" +
    " WHEN (" +
    mdyYear2 +
    ")::int >= 1 THEN CASE" +
    " WHEN (" +
    mdyDay +
    ")::int <= " +
    lastDayOfMonthSql(mdyYear2, mdyMonth) +
    " THEN to_date((" +
    mdyMonth +
    ")::text || '/' || (" +
    mdyDay +
    ")::text || '/' || (" +
    mdyYear2 +
    "), 'MM/DD/YYYY') ELSE NULL END ELSE NULL END" +
    " ELSE NULL END)"
  );
}

function daysToConvertSql(): string {
  return (
    "(CASE" +
    " WHEN " +
    informDateSql("conv.entry_date") +
    " IS NULL OR " +
    informDateSql("h.quote_date") +
    " IS NULL THEN NULL" +
    " WHEN " +
    informDateSql("conv.entry_date") +
    " < " +
    informDateSql("h.quote_date") +
    " THEN NULL" +
    " ELSE (" +
    informDateSql("conv.entry_date") +
    " - " +
    informDateSql("h.quote_date") +
    ") END)"
  );
}

function soValueJoin(matchers: string[], params: unknown[]): string {
  const where = tenantIn("s.tenant_id", matchers, params);
  return (
    " LEFT JOIN (" +
    "SELECT DISTINCT ON (NULLIF(TRIM(s.order_num), ''))" +
    " NULLIF(TRIM(s.order_num), '') AS order_num," +
    " NULLIF(REPLACE(REPLACE(TRIM(s.ord_val::text), ',', ''), ' ', ''), '')::numeric AS ord_val" +
    " FROM public.nte_so_h s" +
    " WHERE NULLIF(TRIM(s.order_num), '') IS NOT NULL AND " +
    where +
    " ORDER BY NULLIF(TRIM(s.order_num), '')" +
    ") so ON so.order_num = conv.so_order_num"
  );
}

export async function summarizeWarehouseQuotes(opts: {
  tenantId: string;
  companyTag?: string | null;
  scope?: CrmBookScope | null;
  conversion?: boolean;
  owner?: string | null;
  assignedNums?: string[] | null;
}): Promise<CrmWarehouseQuoteSummary> {
  const matchers = requireNteTenantMatchers(opts.tenantId, opts.companyTag);
  return wrapCrmDb(CRM_WAREHOUSE_QUOTES_H, "SELECT", async function () {
    const sql = getCrmSql() as any;
    await ensureQuoteTables(sql);
    const includeConversion = opts.conversion !== false;
    if (includeConversion) {
      await requireCrmTable(sql, "nte_so_h", "SELECT", { inform: true });
    }
    const params: unknown[] = [];
    const convJoin = convertedJoin(matchers, params);
    const soJoin = includeConversion ? soValueJoin(matchers, params) : "";
    const where =
      tenantIn("h.tenant_id", matchers, params) +
      " AND " +
      warehouseQuoteWhere(opts.scope, opts.owner, opts.assignedNums, params);
    const status = statusSql();
    const amount = quoteAmountSql();
    const days = daysToConvertSql();
    const conversionSelect = includeConversion
      ? `,
          COALESCE(SUM(CASE WHEN ${status} = 'converted' THEN ${amount} ELSE 0 END), 0) AS converted_quote_amount,
          COALESCE(SUM(CASE WHEN ${status} = 'expired' THEN ${amount} ELSE 0 END), 0) AS expired_amount,
          COUNT(*) FILTER (WHERE ${status} = 'converted' AND so.ord_val IS NOT NULL)::int AS converted_with_so,
          COUNT(*) FILTER (WHERE ${status} = 'converted' AND so.ord_val IS NULL)::int AS converted_without_so,
          SUM(so.ord_val) FILTER (WHERE ${status} = 'converted' AND so.ord_val IS NOT NULL) AS converted_so_amount,
          SUM(${amount}) FILTER (WHERE ${status} = 'converted' AND so.ord_val IS NOT NULL) AS converted_quote_amount_with_so,
          AVG(${days}) FILTER (WHERE ${status} = 'converted' AND ${days} IS NOT NULL) AS avg_days,
          PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY ${days}) FILTER (WHERE ${status} = 'converted' AND ${days} IS NOT NULL) AS median_days,
          COUNT(*) FILTER (WHERE ${status} = 'converted' AND ${days} IS NOT NULL)::int AS dated_conversions,
          COUNT(*) FILTER (WHERE ${status} = 'converted' AND ${days} IS NULL)::int AS undated_conversions`
      : "";
    const rows = await queryRows(
      sql,
      `SELECT
          COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE ${status} = 'open')::int AS open,
          COUNT(*) FILTER (WHERE ${status} = 'expired')::int AS expired,
          COUNT(*) FILTER (WHERE ${status} = 'converted')::int AS converted,
          COALESCE(SUM(CASE WHEN ${status} = 'open' THEN ${amount} ELSE 0 END), 0) AS open_amount
          ${conversionSelect}
       FROM public.nte_quotes_h h
       ${convJoin}
       ${soJoin}
       WHERE ${where}`,
      params
    );
    const row = rows[0] || {};
    const total = Number(row.total) || 0;
    const open = Number(row.open) || 0;
    const expired = Number(row.expired) || 0;
    const converted = Number(row.converted) || 0;
    return {
      total: total,
      open: open,
      expired: expired,
      converted: converted,
      openAmount: parseAmount(row.open_amount) || 0,
      conversion: includeConversion
        ? buildQuoteConversionIntel({
            total: total,
            open: open,
            expired: expired,
            converted: converted,
            convertedQuoteAmount: parseAmount(row.converted_quote_amount),
            expiredAmount: parseAmount(row.expired_amount),
            convertedSoAmount: parseAmount(row.converted_so_amount),
            convertedWithSo: Number(row.converted_with_so) || 0,
            convertedWithoutSo: Number(row.converted_without_so) || 0,
            convertedQuoteAmountWithSo: parseAmount(row.converted_quote_amount_with_so),
            medianDaysToConvert: parseAmount(row.median_days),
            avgDaysToConvert: parseAmount(row.avg_days),
            datedConversions: Number(row.dated_conversions) || 0,
            undatedConversions: Number(row.undated_conversions) || 0,
          })
        : buildQuoteConversionIntel({ total: total, open: open, expired: expired, converted: converted }),
    };
  }, { inform: true });
}

export async function listWarehouseQuotes(opts: {
  tenantId: string;
  companyTag?: string | null;
  q?: string | null;
  status?: string | null;
  custNum?: string | null;
  nteCustomerId?: string | null;
  limit?: number;
  skipSummary?: boolean;
  scope?: CrmBookScope | null;
  owner?: string | null;
  assignedNums?: string[] | null;
}): Promise<{
  quotes: CrmWarehouseQuote[];
  summary: CrmWarehouseQuoteSummary;
  truncated: boolean;
  limit: number;
  source: { env: "CRM_DATABASE_URL"; table: typeof CRM_WAREHOUSE_QUOTES_H; ignored: string[] };
}> {
  const matchers = requireNteTenantMatchers(opts.tenantId, opts.companyTag);
  return wrapCrmDb(CRM_WAREHOUSE_QUOTES_H, "SELECT", async function () {
    const sql = getCrmSql() as any;
    await ensureQuoteTables(sql);
    const cust = usableCustomerJoin(await loadCustomerJoin(sql));
    const nteCustomerId = textField(opts.nteCustomerId);
    const limit = Number.isFinite(opts.limit) && (opts.limit as number) > 0 ? Math.min(Math.floor(opts.limit as number), 500) : 200;
    if (nteCustomerId && !cust) {
      const summary = opts.skipSummary
        ? emptyWarehouseQuoteSummary()
        : await summarizeWarehouseQuotes({
            tenantId: opts.tenantId,
            companyTag: opts.companyTag,
            scope: opts.scope,
            conversion: true,
            owner: opts.owner,
            assignedNums: opts.assignedNums,
          });
      return {
        quotes: [],
        summary: summary,
        truncated: false,
        limit: limit,
        source: {
          env: "CRM_DATABASE_URL",
          table: CRM_WAREHOUSE_QUOTES_H,
          ignored: ["public.quotes_header", "public.quotes_converted", "public.quotes_detail"],
        },
      };
    }
    const params: unknown[] = [];
    const convJoin = convertedJoin(matchers, params);
    const custJoin = customerJoinSql(cust, matchers, params);
    const where = [
      tenantIn("h.tenant_id", matchers, params),
      warehouseQuoteWhere(opts.scope, opts.owner, opts.assignedNums, params),
      searchSql(textField(opts.q), params),
    ];
    const status = parseQuoteStatusFilter(opts.status);
    if (status) {
      params.push(status);
      where.push(statusSql() + " = $" + params.length);
    }
    const custNum = textField(opts.custNum);
    if (custNum) {
      params.push(custNum);
      where.push("TRIM(h.cust_num) = $" + params.length);
    }
    if (nteCustomerId && cust) {
      params.push(nteCustomerId);
      where.push("TRIM(c." + ident(cust.id) + "::text) = $" + params.length);
    }
    params.push(limit + 1);
    const listP = queryRows(
      sql,
      `SELECT ${quoteHeaderSelect(cust)},
              ${statusSql()} AS status
       FROM public.nte_quotes_h h
       ${convJoin}
       ${custJoin}
       WHERE ${where.join(" AND ")}
       ORDER BY CASE ${statusSql()} WHEN 'open' THEN 0 WHEN 'converted' THEN 1 ELSE 2 END,
                NULLIF(TRIM(h.quote_date), '') DESC NULLS LAST,
                NULLIF(TRIM(h.order_num), '') DESC
       LIMIT $${params.length}`,
      params
    );
    const summaryP = opts.skipSummary
      ? Promise.resolve(emptyWarehouseQuoteSummary())
      : summarizeWarehouseQuotes({
          tenantId: opts.tenantId,
          companyTag: opts.companyTag,
          scope: opts.scope,
          conversion: true,
          owner: opts.owner,
          assignedNums: opts.assignedNums,
        });
    const [rows, summary] = await Promise.all([listP, summaryP]);
    const quotes: CrmWarehouseQuote[] = [];
    for (let i = 0; i < rows.length && quotes.length < limit; i++) {
      const mapped = mapWarehouseQuote(rows[i]);
      if (mapped && warehouseQuoteMatchesQuery(mapped, opts.q)) quotes.push(mapped);
    }
    return {
      quotes: quotes,
      summary: summary,
      truncated: rows.length > limit,
      limit: limit,
      source: {
        env: "CRM_DATABASE_URL",
        table: CRM_WAREHOUSE_QUOTES_H,
        ignored: ["public.quotes_header", "public.quotes_converted", "public.quotes_detail"],
      },
    };
  }, { inform: true });
}

export async function getWarehouseQuote(opts: {
  tenantId: string;
  companyTag?: string | null;
  quoteId: string;
  scope?: CrmBookScope | null;
}): Promise<CrmWarehouseQuoteDetail | null> {
  const quoteId = textField(opts.quoteId);
  if (!quoteId) return null;
  const matchers = requireNteTenantMatchers(opts.tenantId, opts.companyTag);
  return wrapCrmDb(CRM_WAREHOUSE_QUOTES_H, "SELECT", async function () {
    const sql = getCrmSql() as any;
    await ensureQuoteTables(sql);
    await requireCrmTable(sql, "nte_quotes_d", "SELECT", { inform: true });
    const cust = usableCustomerJoin(await loadCustomerJoin(sql));
    const params: unknown[] = [];
    const convJoin = convertedJoin(matchers, params);
    const custJoin = customerJoinSql(cust, matchers, params);
    params.push(quoteId);
    const where = [
      "NULLIF(TRIM(h.order_num), '') = $" + params.length,
      tenantIn("h.tenant_id", matchers, params),
      warehouseBookWhere(opts.scope, params),
    ];
    const rows = await queryRows(
      sql,
      `SELECT ${quoteHeaderSelect(cust)},
              ${statusSql()} AS status
       FROM public.nte_quotes_h h
       ${convJoin}
       ${custJoin}
       WHERE ${where.join(" AND ")}
       LIMIT 1`,
      params
    );
    if (!rows.length) return null;
    const header = mapWarehouseQuote(rows[0]);
    if (!header) return null;
    const lines = await listQuoteLines({
      sql: sql,
      tenantId: opts.tenantId,
      companyTag: opts.companyTag,
      orderNum: header.quoteNumber,
    });
    const bookedSo = header.soOrderNum
      ? await getBookedSalesOrder({
          tenantId: opts.tenantId,
          companyTag: opts.companyTag,
          orderNum: header.soOrderNum,
          includeLines: true,
        })
      : null;
    return {
      ...header,
      lines: lines,
      bookedSo: bookedSo,
    };
  }, { inform: true });
}

async function listQuoteLines(opts: {
  sql: any;
  tenantId: string;
  companyTag?: string | null;
  orderNum: string;
}): Promise<CrmQuoteLine[]> {
  const params: unknown[] = [opts.orderNum];
  const where = [
    "NULLIF(TRIM(d.order_num), '') = $1",
    tenantIn("d.tenant_id", requireNteTenantMatchers(opts.tenantId, opts.companyTag), params),
  ];
  const rows = await queryRows(
    opts.sql,
    `SELECT
        NULLIF(TRIM(d.order_num), '') AS order_num,
        NULLIF(TRIM(d.prod), '') AS prod,
        NULLIF(REPLACE(REPLACE(TRIM(d.qty_open::text), ',', ''), ' ', ''), '')::numeric AS qty_open,
        NULLIF(REPLACE(REPLACE(TRIM(d.price::text), ',', ''), ' ', ''), '')::numeric AS price,
        NULLIF(REPLACE(REPLACE(TRIM(d.net_price::text), ',', ''), ' ', ''), '')::numeric AS net_price,
        NULLIF(REPLACE(REPLACE(TRIM(d.gp_dollars::text), ',', ''), ' ', ''), '')::numeric AS gp_dollars,
        NULLIF(TRIM(d.uom), '') AS uom,
        NULLIF(TRIM(d.line_cnt), '') AS line_cnt,
        NULLIF(TRIM(d.line_item_whse), '') AS line_item_whse,
        NULLIF(TRIM(d.item_group_name), '') AS item_group_name
     FROM public.nte_quotes_d d
     WHERE ${where.join(" AND ")}
     ORDER BY COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d.line_cnt), '[^0-9]', '', 'g'), '')::int, 0), d.prod`,
    params
  );
  const out: CrmQuoteLine[] = [];
  for (let i = 0; i < rows.length; i++) {
    const line = mapQuoteLine(rows[i]);
    if (line) out.push(line);
  }
  return out;
}

function soMoneySql(column: string, alias: string): string {
  return (
    "NULLIF(REPLACE(REPLACE(TRIM(h." +
    ident(column) +
    "::text), ',', ''), ' ', ''), '')::numeric AS " +
    ident(alias)
  );
}

export async function getBookedSalesOrder(opts: {
  tenantId: string;
  companyTag?: string | null;
  orderNum: string;
  includeLines?: boolean;
}): Promise<CrmBookedSo | null> {
  const orderNum = textField(opts.orderNum);
  if (!orderNum) return null;
  const matchers = requireNteTenantMatchers(opts.tenantId, opts.companyTag);
  return wrapCrmDb(CRM_WAREHOUSE_SO_H, "SELECT", async function () {
    const sql = getCrmSql() as any;
    await requireCrmTable(sql, "nte_so_h", "SELECT", { inform: true });
    const cust = usableCustomerJoin(await loadCustomerJoin(sql));
    const params: unknown[] = [];
    const custJoin = customerJoinSql(cust, matchers, params);
    params.push(orderNum);
    const where = ["NULLIF(TRIM(h.order_num), '') = $" + params.length, tenantIn("h.tenant_id", matchers, params)];
    const customerId = cust && custJoin
      ? "c." + ident(cust.id) + "::text AS nte_customer_id"
      : "NULL::text AS nte_customer_id";
    const accountName = cust && custJoin
      ? "COALESCE(NULLIF(TRIM(c." + ident(cust.name) + "::text), ''), NULLIF(TRIM(h.cname), ''), NULLIF(TRIM(h.name), ''), NULLIF(TRIM(h.cust_num), '')) AS account_name"
      : "COALESCE(NULLIF(TRIM(h.cname), ''), NULLIF(TRIM(h.name), ''), NULLIF(TRIM(h.cust_num), '')) AS account_name";
    const rows = await queryRows(
      sql,
      `SELECT
          NULLIF(TRIM(h.order_num), '') AS order_num,
          NULLIF(TRIM(h.cust_num), '') AS cust_num,
          NULLIF(TRIM(h.cname), '') AS cname,
          NULLIF(TRIM(h.name), '') AS name,
          NULLIF(TRIM(h.date), '') AS ord_date,
          NULLIF(TRIM(h.writer), '') AS writer,
          NULLIF(TRIM(h.slsman), '') AS salesman,
          NULLIF(TRIM(h.branch), '') AS branch,
          NULLIF(TRIM(h.whse), '') AS warehouse,
          NULLIF(TRIM(h.all_status), '') AS all_status,
          ${soMoneySql("ord_val", "ord_val")},
          ${soMoneySql("mdse_tot", "mdse_tot")},
          ${soMoneySql("cost_tot", "cost_tot")},
          ${soMoneySql("gp_dollar", "gp")},
          ${soMoneySql("tax_amt", "tax_amt")},
          ${soMoneySql("freight", "freight")},
          ${soMoneySql("misc_charge_amt", "misc_charge_amt")},
          ${customerId},
          ${accountName}
       FROM public.nte_so_h h
       ${custJoin}
       WHERE ${where.join(" AND ")}
       LIMIT 1`,
      params
    );
    const href = "/crm/orders/" + encodeURIComponent(orderNum);
    if (!rows.length) {
      return {
        orderNum: orderNum,
        href: href,
        custNum: "",
        customerName: "",
        nteCustomerId: "",
        accountHref: null,
        ordDate: "",
        writer: "",
        salesman: "",
        branch: "",
        warehouse: "",
        allStatus: "",
        dollars: emptyQuoteDollars(),
        found: false,
        lines: [],
      };
    }
    const row = rows[0];
    const nteCustomerId = textField(row.nte_customer_id);
    let lines: CrmQuoteLine[] = [];
    if (opts.includeLines !== false) {
      lines = await listSoLines({
        sql: sql,
        tenantId: opts.tenantId,
        companyTag: opts.companyTag,
        orderNum: orderNum,
      });
    }
    return {
      orderNum: orderNum,
      href: href,
      custNum: textField(row.cust_num),
      customerName: textField(row.account_name) || textField(row.cname) || textField(row.name),
      nteCustomerId: nteCustomerId,
      accountHref: nteCustomerId ? crmAccountHref(nteCustomerId) : null,
      ordDate: parseInformDate(row.ord_date),
      writer: textField(row.writer),
      salesman: textField(row.salesman),
      branch: textField(row.branch),
      warehouse: textField(row.warehouse),
      allStatus: textField(row.all_status),
      dollars: mapQuoteDollars(row),
      found: true,
      lines: lines,
    };
  }, { inform: true });
}

async function listSoLines(opts: {
  sql: any;
  tenantId: string;
  companyTag?: string | null;
  orderNum: string;
}): Promise<CrmQuoteLine[]> {
  await requireCrmTable(opts.sql, "nte_so_d", "SELECT", { inform: true });
  const available = await loadTableColumns(opts.sql, "nte_so_d");
  const orderCol = pickColumn(available, ["ORDER#", "order_num", "ord_num"]) || "ORDER#";
  const prodCol = pickColumn(available, ["PROD", "prod"]) || "PROD";
  const qtyCol = pickColumn(available, ["QTY.OPEN", "qty_open", "QTYORD"]);
  const priceCol = pickColumn(available, ["PRICE", "price"]);
  const netCol = pickColumn(available, ["NET.PRICE", "net_price"]);
  const gpCol = pickColumn(available, ["GP.DOLLARS", "gp_dollars", "gp"]);
  const uomCol = pickColumn(available, ["UOM", "uom"]);
  const lineCol = pickColumn(available, ["LINE.CNT", "line_cnt", "LIN.C"]);
  const whseCol = pickColumn(available, ["LINE.ITEM.WHSE", "line_item_whse"]);
  const params: unknown[] = [opts.orderNum];
  const where = [
    "NULLIF(TRIM(d." + ident(orderCol) + "::text), '') = $1",
    tenantIn("d.tenant_id", requireNteTenantMatchers(opts.tenantId, opts.companyTag), params),
  ];
  const numExpr = function (column: string | null, alias: string) {
    if (!column) return "NULL::numeric AS " + ident(alias);
    return (
      "NULLIF(REPLACE(REPLACE(TRIM(d." +
      ident(column) +
      "::text), ',', ''), ' ', ''), '')::numeric AS " +
      ident(alias)
    );
  };
  const textExpr = function (column: string | null, alias: string) {
    if (!column) return "NULL::text AS " + ident(alias);
    return "NULLIF(TRIM(d." + ident(column) + "::text), '') AS " + ident(alias);
  };
  const rows = await queryRows(
    opts.sql,
    `SELECT
        NULLIF(TRIM(d.${ident(orderCol)}::text), '') AS order_num,
        ${textExpr(prodCol, "prod")},
        ${numExpr(qtyCol, "qty_open")},
        ${numExpr(priceCol, "price")},
        ${numExpr(netCol, "net_price")},
        ${numExpr(gpCol, "gp_dollars")},
        ${textExpr(uomCol, "uom")},
        ${textExpr(lineCol, "line_cnt")},
        ${textExpr(whseCol, "line_item_whse")}
     FROM public.nte_so_d d
     WHERE ${where.join(" AND ")}
     ORDER BY d.${ident(prodCol)}`,
    params
  );
  const out: CrmQuoteLine[] = [];
  for (let i = 0; i < rows.length; i++) {
    const line = mapQuoteLine(rows[i]);
    if (line) out.push(line);
  }
  return out;
}
