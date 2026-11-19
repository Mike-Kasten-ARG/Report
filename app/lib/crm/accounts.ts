import { neon } from "@neondatabase/serverless";
import { registerPgDateParser } from "../pgDate";
import {
  accountMatchesQuery,
  accountTouchKeys,
  applyAccountLastTouches,
  crmDatabaseUrlFromEnv,
  crmTenantMatchers,
  nteTenantMatchers,
  lastTouchesByAccountKey,
  mapCrmAccountRow,
  mapCrmAccountRows,
  textField,
  type CrmAccount,
} from "./accountsModel";
import { CRM_ACCOUNTS_FULL_LIMIT, CRM_ACCOUNTS_LITE_LIMIT, sliceLiteList } from "./chromeLoad";
import {
  CRM_GEO_ACCOUNT_SCAN,
  composeCustomerAddress,
  customerGeoHasAddress,
  pickCustomerGeoColumns,
  sortByDistance,
  type CustomerGeoColumns,
  type GeoPoint,
} from "./geo";
import { attachDistances } from "./geoLocate";
import { clientError } from "../http/clientError";
import { probeCrmTable, requireCrmTable, wrapCrmDb } from "./schemaErrors";
import { crmScopeSeesAll, type CrmBookScope } from "../auth/crmRoles";

export type { CrmAccount } from "./accountsModel";
export {
  accountMatchesQuery,
  accountTouchKeys,
  applyAccountLastTouches,
  crmDatabaseUrlFromEnv,
  formatAccountLastTouch,
  lastTouchesByAccountKey,
  mapCrmAccountRow,
  mapCrmAccountRows,
  resolveCrmTenantId,
} from "./accountsModel";

/**
 * Accounts reads CRM tables through CRM_DATABASE_URL only.
 * Coder 5 owns the shared CRM_DATABASE_URL helper — this stays accounts-scoped
 * so we do not take ownership of app/lib/crm/db.ts.
 */
export function getCrmAccountsSql() {
  registerPgDateParser();
  if (sqlForTests) return sqlForTests;
  return neon(crmDatabaseUrlFromEnv()) as any;
}

type AccountColumns = {
  id: string;
  name: string;
  accountNumber: string | null;
  status: string | null;
  phone: string | null;
  email: string | null;
  creditHold: string | null;
  informCustomerId: string | null;
  tenantId: string | null;
  salesman: string | null;
  geo: CustomerGeoColumns;
};

const ID_CANDIDATES = ["id", "nte_customer_id", "customer_id"];
const NAME_CANDIDATES = ["name", "customer_name", "cust_name", "cust_nm"];
const ACCOUNT_CANDIDATES = ["account_number", "account_no", "acct_num", "cust_num"];
const STATUS_CANDIDATES = ["status", "account_status", "cust_status"];
const PHONE_CANDIDATES = ["phone", "phone_number", "phone_no"];
const EMAIL_CANDIDATES = ["email", "email_address"];
const HOLD_CANDIDATES = ["credit_hold", "credithold", "on_hold"];
const INFORM_CANDIDATES = ["inform_customer_id", "inform_cust_id", "cust_num"];
const TENANT_CANDIDATES = ["tenant_id"];
const SALESMAN_CANDIDATES = [
  "slmn_name_full",
  "salesman",
  "slsman",
  "slsmn",
  "slmn_name",
  "sales_rep",
  "slsman_name",
];

let cachedColumns: AccountColumns | null = null;
let sqlForTests: any = null;

function ident(name: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
    throw new Error("Invalid customer column");
  }
  return name;
}

function pickColumn(available: Set<string>, candidates: string[]): string | null {
  for (let i = 0; i < candidates.length; i++) {
    if (available.has(candidates[i])) return candidates[i];
  }
  return null;
}

function requireColumn(available: Set<string>, candidates: string[], label: string): string {
  const col = pickColumn(available, candidates);
  if (!col) {
    throw new Error("public.nte_customer is missing " + label + " (tried " + candidates.join(", ") + ")");
  }
  return col;
}

async function queryRows(sql: any, text: string, params: unknown[] = []): Promise<Record<string, unknown>[]> {
  const result = typeof sql.query === "function" ? await sql.query(text, params) : await sql(text, params);
  if (Array.isArray(result)) return result as Record<string, unknown>[];
  if (result && Array.isArray(result.rows)) return result.rows as Record<string, unknown>[];
  return [];
}

async function loadAccountColumns(sql: any): Promise<AccountColumns> {
  if (cachedColumns) return cachedColumns;
  const rows = await queryRows(
    sql,
    `SELECT column_name
     FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'nte_customer'
     ORDER BY ordinal_position`
  );
  const available = new Set<string>();
  for (let i = 0; i < rows.length; i++) {
    const name = textField(rows[i].column_name).toLowerCase();
    if (name) available.add(name);
  }
  if (!available.size) {
    await requireCrmTable(sql, "nte_customer", "SELECT", { inform: true });
    throw new Error("public.nte_customer was not found on CRM_DATABASE_URL");
  }
  cachedColumns = {
    id: requireColumn(available, ID_CANDIDATES, "id"),
    name: requireColumn(available, NAME_CANDIDATES, "name"),
    accountNumber: pickColumn(available, ACCOUNT_CANDIDATES),
    status: pickColumn(available, STATUS_CANDIDATES),
    phone: pickColumn(available, PHONE_CANDIDATES),
    email: pickColumn(available, EMAIL_CANDIDATES),
    creditHold: pickColumn(available, HOLD_CANDIDATES),
    informCustomerId: pickColumn(available, INFORM_CANDIDATES),
    tenantId: pickColumn(available, TENANT_CANDIDATES),
    salesman: pickColumn(available, SALESMAN_CANDIDATES),
    geo: pickCustomerGeoColumns(available),
  };
  return cachedColumns;
}

function selectExpr(column: string | null, alias: string): string {
  return (column ? ident(column) + "::text" : "NULL") + " AS " + ident(alias);
}

function selectList(cols: AccountColumns, withAddress: boolean): string {
  const parts = [
    ident(cols.id) + "::text AS nte_customer_id",
    ident(cols.name) + "::text AS name",
    (cols.accountNumber ? ident(cols.accountNumber) + "::text" : "NULL") + " AS account_number",
    (cols.status ? ident(cols.status) + "::text" : "NULL") + " AS status",
    (cols.phone ? ident(cols.phone) + "::text" : "NULL") + " AS phone",
    (cols.email ? ident(cols.email) + "::text" : "NULL") + " AS email",
    (cols.creditHold ? ident(cols.creditHold) + "::text" : "NULL") + " AS credit_hold",
    (cols.informCustomerId ? ident(cols.informCustomerId) + "::text" : "NULL") + " AS inform_customer_id",
    (cols.salesman ? ident(cols.salesman) + "::text" : "NULL") + " AS salesman",
  ];
  if (withAddress) {
    parts.push(
      selectExpr(cols.geo.shipAddress1, "ship_to_address1"),
      selectExpr(cols.geo.shipCity, "ship_to_city"),
      selectExpr(cols.geo.shipState, "ship_to_state"),
      selectExpr(cols.geo.shipPostal, "ship_to_postal_code"),
      selectExpr(cols.geo.shipCountry, "ship_to_country"),
      selectExpr(cols.geo.billAddress1, "bill_to_address1"),
      selectExpr(cols.geo.billCity, "bill_to_city"),
      selectExpr(cols.geo.billState, "bill_to_state"),
      selectExpr(cols.geo.billPostal, "bill_to_postal_code"),
      selectExpr(cols.geo.billCountry, "bill_to_country")
    );
  }
  return parts.join(",\n        ");
}

function tenantWhere(cols: AccountColumns, matchers: string[], params: unknown[]): string {
  if (!matchers.length) throw new Error("Select a tenant");
  if (!cols.tenantId) return "TRUE";
  const placeholders: string[] = [];
  for (let i = 0; i < matchers.length; i++) {
    params.push(matchers[i]);
    placeholders.push("$" + params.length);
  }
  return "TRIM(" + ident(cols.tenantId) + "::text) IN (" + placeholders.join(", ") + ")";
}

function customerBookCols(cols: AccountColumns): string[] {
  const out: string[] = [];
  const seen: Record<string, boolean> = {};
  const candidates = [cols.informCustomerId, cols.accountNumber];
  for (let i = 0; i < candidates.length; i++) {
    const col = candidates[i];
    if (!col || seen[col]) continue;
    seen[col] = true;
    out.push(col);
  }
  return out;
}

/** Salesperson book = Inform cust_num from nte_so_h, not nte_customer.slsman. */
function customerBookWhere(cols: AccountColumns, scope: CrmBookScope | null | undefined, params: unknown[]): string {
  if (crmScopeSeesAll(scope)) return "TRUE";
  const nums = scope && scope.customerNums ? scope.customerNums : [];
  if (!nums.length) return "FALSE";
  const fields = customerBookCols(cols);
  if (!fields.length) return "FALSE";
  params.push(nums.join("\u001f"));
  const inList =
    "(SELECT LOWER(TRIM(x)) FROM unnest(string_to_array($" +
    params.length +
    "::text, chr(31))) AS x WHERE NULLIF(TRIM(x), '') IS NOT NULL)";
  const parts: string[] = [];
  for (let i = 0; i < fields.length; i++) {
    parts.push("LOWER(TRIM(COALESCE(" + ident(fields[i]) + "::text, ''))) IN " + inList);
  }
  return "(" + parts.join(" OR ") + ")";
}

const ACTIVITY_TENANT_CANDIDATES = ["tenant_id", "tenant"];
const ACTIVITY_CREATED_AT_CANDIDATES = ["created_at", "createdat", "inserted_at"];
const ACTIVITY_ACCOUNT_KEY_CANDIDATES = ["account_cust_num", "customer_id", "nte_customer_id", "account_id"];

type ActivityTouchColumns = {
  tenant: string;
  createdAt: string;
  accountKeys: string[];
};

let cachedActivityTouchColumns: ActivityTouchColumns | null = null;

async function loadActivityTouchColumns(sql: any): Promise<ActivityTouchColumns | null> {
  if (cachedActivityTouchColumns) return cachedActivityTouchColumns;
  try {
    await probeCrmTable(sql, "crm_activities");
  } catch {
    return null;
  }
  const rows = await queryRows(
    sql,
    `SELECT column_name
     FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'crm_activities'
     ORDER BY ordinal_position`
  );
  const available = new Set<string>();
  for (let i = 0; i < rows.length; i++) {
    const name = textField(rows[i].column_name).toLowerCase();
    if (name) available.add(name);
  }
  const tenant = pickColumn(available, ACTIVITY_TENANT_CANDIDATES);
  const createdAt = pickColumn(available, ACTIVITY_CREATED_AT_CANDIDATES);
  const accountKeys: string[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < ACTIVITY_ACCOUNT_KEY_CANDIDATES.length; i++) {
    const col = ACTIVITY_ACCOUNT_KEY_CANDIDATES[i];
    if (!available.has(col) || seen[col]) continue;
    seen[col] = true;
    accountKeys.push(col);
  }
  if (!tenant || !createdAt || !accountKeys.length) return null;
  cachedActivityTouchColumns = { tenant: tenant, createdAt: createdAt, accountKeys: accountKeys };
  return cachedActivityTouchColumns;
}

function activityTenantWhere(cols: ActivityTouchColumns, matchers: string[], params: unknown[]): string {
  if (!matchers.length) throw new Error("Select a tenant");
  const placeholders: string[] = [];
  for (let i = 0; i < matchers.length; i++) {
    params.push(matchers[i]);
    placeholders.push("$" + params.length);
  }
  return "TRIM(" + ident(cols.tenant) + "::text) IN (" + placeholders.join(", ") + ")";
}

function activityKeyInList(keys: string[], params: unknown[]): string {
  params.push(keys.join("\u001f"));
  return (
    "(SELECT LOWER(TRIM(x)) FROM unnest(string_to_array($" +
    params.length +
    "::text, chr(31))) AS x WHERE NULLIF(TRIM(x), '') IS NOT NULL)"
  );
}

/**
 * Last touch = MAX(created_at) on public.crm_activities.
 * Matches account_cust_num and/or customer_id / nte_customer_id to the listed
 * account keys. follow_up_at is a due date — not last touch.
 * Probe-only: missing table or columns leaves lastTouchAt empty.
 */
export async function attachAccountLastTouches(opts: {
  sql: any;
  tenantId: string;
  accounts: CrmAccount[];
}): Promise<CrmAccount[]> {
  const accounts = opts.accounts;
  if (!accounts.length) return accounts;
  try {
    const cols = await loadActivityTouchColumns(opts.sql);
    if (!cols) return accounts;
    const keys: string[] = [];
    const seen: Record<string, boolean> = {};
    for (let i = 0; i < accounts.length; i++) {
      const accountKeys = accountTouchKeys(accounts[i]);
      for (let k = 0; k < accountKeys.length; k++) {
        if (seen[accountKeys[k]]) continue;
        seen[accountKeys[k]] = true;
        keys.push(accountKeys[k]);
      }
    }
    if (!keys.length) return accounts;
    const params: unknown[] = [];
    const tenantSql = activityTenantWhere(cols, crmTenantMatchers(opts.tenantId), params);
    const inList = activityKeyInList(keys, params);
    const unions: string[] = [];
    for (let i = 0; i < cols.accountKeys.length; i++) {
      const col = ident(cols.accountKeys[i]);
      unions.push(
        "SELECT LOWER(TRIM(" +
          col +
          "::text)) AS account_key, MAX(" +
          ident(cols.createdAt) +
          ") AS last_touch_at FROM public.crm_activities WHERE " +
          tenantSql +
          " AND LOWER(TRIM(COALESCE(" +
          col +
          "::text, ''))) IN " +
          inList +
          " GROUP BY 1"
      );
    }
    const rows = await queryRows(
      opts.sql,
      "SELECT account_key, MAX(last_touch_at) AS last_touch_at FROM (" +
        unions.join(" UNION ALL ") +
        ") last_touch WHERE NULLIF(account_key, '') IS NOT NULL GROUP BY 1",
      params
    );
    return applyAccountLastTouches(accounts, lastTouchesByAccountKey(rows));
  } catch {
    return accounts;
  }
}

function searchWhere(cols: AccountColumns, q: string, params: unknown[]): string {
  const needle = textField(q).toLowerCase();
  if (!needle) return "TRUE";
  params.push("%" + needle + "%");
  const p = "$" + params.length;
  const nameExpr = "LOWER(COALESCE(" + ident(cols.name) + "::text, '')) LIKE " + p;
  if (!cols.accountNumber) return nameExpr;
  return (
    "(" +
    nameExpr +
    " OR LOWER(COALESCE(" +
    ident(cols.accountNumber) +
    "::text, '')) LIKE " +
    p +
    ")"
  );
}

export async function listCrmAccountsPage(opts: {
  tenantId: string;
  companyTag?: string | null;
  q?: string | null;
  limit?: number;
  lite?: boolean;
  origin?: GeoPoint | null;
  scope?: CrmBookScope | null;
}): Promise<{
  accounts: CrmAccount[];
  truncated: boolean;
  limit: number;
  lite: boolean;
  sort: "name" | "near";
  located?: number;
  missingGeo?: number;
}> {
  return wrapCrmDb("public.nte_customer", "SELECT", async function () {
  const sql = getCrmAccountsSql();
  const cols = await loadAccountColumns(sql);
  const params: unknown[] = [];
  const where = [
    tenantWhere(cols, nteTenantMatchers(opts.tenantId, opts.companyTag), params),
    searchWhere(cols, textField(opts.q), params),
    customerBookWhere(cols, opts.scope, params),
  ];
  const lite = !!opts.lite;
  const near = !!(opts.origin && customerGeoHasAddress(cols.geo));
  const requested =
    Number.isFinite(opts.limit) && (opts.limit as number) > 0
      ? Math.floor(opts.limit as number)
      : lite
        ? CRM_ACCOUNTS_LITE_LIMIT
        : CRM_ACCOUNTS_FULL_LIMIT;
  const limit = Math.min(requested, 500);
  const fetchLimit = near ? Math.max(limit, CRM_GEO_ACCOUNT_SCAN) : limit;
  params.push(fetchLimit + 1);
  const orderSql = near
    ? ident(cols.id) + " ASC"
    : ident(cols.name) + " ASC NULLS LAST, " + ident(cols.id) + " ASC";
  const rows = await queryRows(
    sql,
    `SELECT ${selectList(cols, near)}
     FROM public.nte_customer
     WHERE ${where.join(" AND ")}
     ORDER BY ${orderSql}
     LIMIT $${params.length}`,
    params
  );
  let accounts = mapCrmAccountRows(rows);
  const q = textField(opts.q);
  if (q) {
    accounts = accounts.filter(function (account) {
      return accountMatchesQuery(account, q);
    });
  }
  let located = 0;
  let missingGeo = 0;
  if (near && opts.origin) {
    const ranked = await attachDistances(sql, rows, {
      origin: opts.origin,
      addressOf: function (row) {
        return composeCustomerAddress(row, cols.geo);
      },
    });
    const byId: Record<string, (typeof ranked)[number]> = {};
    for (let i = 0; i < ranked.length; i++) {
      const id = textField(ranked[i].row.nte_customer_id != null ? ranked[i].row.nte_customer_id : ranked[i].row.id);
      if (id) byId[id] = ranked[i];
      if (ranked[i].distanceMiles != null) located += 1;
      else missingGeo += 1;
    }
    accounts = sortByDistance(accounts, function (account) {
      const hit = byId[account.nteCustomerId];
      return hit ? hit.distanceMiles : null;
    }).map(function (account) {
      const hit = byId[account.nteCustomerId];
      if (!hit || !hit.address) return account;
      return {
        ...account,
        addressLine: hit.address.line1,
        city: hit.address.city,
        state: hit.address.state,
        postalCode: hit.address.postal,
        geoSource: hit.address.source,
        geoLabel: hit.address.label,
        distanceMiles: hit.distanceMiles,
      };
    });
  }
  const sliced = sliceLiteList(accounts, limit);
  const withTouch = await attachAccountLastTouches({
    sql: sql,
    tenantId: opts.tenantId,
    accounts: sliced.rows,
  });
  return {
    accounts: withTouch,
    truncated: sliced.truncated,
    limit: limit,
    lite: lite,
    sort: near ? "near" : "name",
    located: near ? located : undefined,
    missingGeo: near ? missingGeo : undefined,
  };
  }, { inform: true });
}

export async function listCrmAccounts(opts: {
  tenantId: string;
  companyTag?: string | null;
  q?: string | null;
  limit?: number;
  lite?: boolean;
  origin?: GeoPoint | null;
  scope?: CrmBookScope | null;
}): Promise<CrmAccount[]> {
  return (await listCrmAccountsPage(opts)).accounts;
}

function accountKeyWhere(cols: AccountColumns, params: unknown[], accountKey: string, matchCustNum: boolean): string {
  params.push(accountKey);
  const idEq = ident(cols.id) + "::text = $1";
  if (!matchCustNum) return idEq;
  const parts = [idEq];
  if (cols.accountNumber) parts.push(ident(cols.accountNumber) + "::text = $1");
  if (cols.informCustomerId && cols.informCustomerId !== cols.accountNumber) {
    parts.push(ident(cols.informCustomerId) + "::text = $1");
  }
  return "(" + parts.join(" OR ") + ")";
}

async function loadCrmAccountRow(opts: {
  tenantId: string;
  companyTag?: string | null;
  accountKey: string;
  scope?: CrmBookScope | null;
  matchCustNum: boolean;
}): Promise<CrmAccount | null> {
  const accountKey = textField(opts.accountKey);
  if (!accountKey) return null;
  return wrapCrmDb("public.nte_customer", "SELECT", async function () {
    const sql = getCrmAccountsSql();
    const cols = await loadAccountColumns(sql);
    const params: unknown[] = [];
    const keySql = accountKeyWhere(cols, params, accountKey, opts.matchCustNum);
    const where = [
      keySql,
      tenantWhere(cols, nteTenantMatchers(opts.tenantId, opts.companyTag), params),
      customerBookWhere(cols, opts.scope, params),
    ];
    // Prefer an exact id match. If several in-scope rows share a customer
    // number, pick the lowest uuid so the choice is deterministic.
    const orderSql = opts.matchCustNum
      ? " ORDER BY CASE WHEN " + ident(cols.id) + "::text = $1 THEN 0 ELSE 1 END, " + ident(cols.id) + " ASC"
      : "";
    const rows = await queryRows(
      sql,
      `SELECT ${selectList(cols, false)}
       FROM public.nte_customer
       WHERE ${where.join(" AND ")}
       ${orderSql}
       LIMIT 1`,
      params
    );
    return rows.length ? mapCrmAccountRow(rows[0]) : null;
  }, { inform: true });
}

export async function getCrmAccount(opts: {
  tenantId: string;
  companyTag?: string | null;
  nteCustomerId: string;
  scope?: CrmBookScope | null;
}): Promise<CrmAccount | null> {
  return loadCrmAccountRow({
    tenantId: opts.tenantId,
    companyTag: opts.companyTag,
    accountKey: opts.nteCustomerId,
    scope: opts.scope,
    matchCustNum: false,
  });
}

/**
 * Tenant + book scoped account lookup by nte_customer.id or Inform cust_num.
 * Compare as text only. Scope is required so a missing book cannot see-all.
 */
export async function getCrmAccountByIdOrCustNum(opts: {
  tenantId: string;
  companyTag?: string | null;
  accountKey: string;
  scope: CrmBookScope;
}): Promise<CrmAccount | null> {
  if (!opts.scope) throw clientError(400, "scope is required");
  return loadCrmAccountRow({
    tenantId: opts.tenantId,
    companyTag: opts.companyTag,
    accountKey: opts.accountKey,
    scope: opts.scope,
    matchCustNum: true,
  });
}

export function resetCrmAccountColumnsForTests(): void {
  cachedColumns = null;
}

export function setCrmAccountsSqlForTests(sql: any | null): void {
  sqlForTests = sql;
}
