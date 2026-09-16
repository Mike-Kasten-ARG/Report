import { neon } from "@neondatabase/serverless";
import {
  accountMatchesQuery,
  crmDatabaseUrlFromEnv,
  crmTenantMatchers,
  mapCrmAccountRow,
  mapCrmAccountRows,
  textField,
  type CrmAccount,
} from "./accountsModel";
import { CRM_ACCOUNTS_FULL_LIMIT, CRM_ACCOUNTS_LITE_LIMIT, sliceLiteList } from "./chromeLoad";
import { requireCrmTable, wrapCrmDb } from "./schemaErrors";

export type { CrmAccount } from "./accountsModel";
export {
  accountMatchesQuery,
  crmDatabaseUrlFromEnv,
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

let cachedColumns: AccountColumns | null = null;

function ident(name: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
    throw new Error("Invalid nte_customer column");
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
  };
  return cachedColumns;
}

function selectList(cols: AccountColumns): string {
  const parts = [
    ident(cols.id) + "::text AS nte_customer_id",
    ident(cols.name) + "::text AS name",
    (cols.accountNumber ? ident(cols.accountNumber) + "::text" : "NULL") + " AS account_number",
    (cols.status ? ident(cols.status) + "::text" : "NULL") + " AS status",
    (cols.phone ? ident(cols.phone) + "::text" : "NULL") + " AS phone",
    (cols.email ? ident(cols.email) + "::text" : "NULL") + " AS email",
    (cols.creditHold ? ident(cols.creditHold) + "::text" : "NULL") + " AS credit_hold",
    (cols.informCustomerId ? ident(cols.informCustomerId) + "::text" : "NULL") + " AS inform_customer_id",
  ];
  return parts.join(",\n        ");
}

function tenantWhere(cols: AccountColumns, matchers: string[], params: unknown[]): string {
  if (!cols.tenantId || !matchers.length) return "TRUE";
  const placeholders: string[] = [];
  for (let i = 0; i < matchers.length; i++) {
    params.push(matchers[i]);
    placeholders.push("$" + params.length);
  }
  return "TRIM(" + ident(cols.tenantId) + "::text) IN (" + placeholders.join(", ") + ")";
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
  q?: string | null;
  limit?: number;
  lite?: boolean;
}): Promise<{ accounts: CrmAccount[]; truncated: boolean; limit: number; lite: boolean }> {
  return wrapCrmDb("public.nte_customer", "SELECT", async function () {
  const sql = getCrmAccountsSql();
  const cols = await loadAccountColumns(sql);
  const params: unknown[] = [];
  const where = [tenantWhere(cols, crmTenantMatchers(opts.tenantId), params), searchWhere(cols, textField(opts.q), params)];
  const lite = !!opts.lite;
  const requested =
    Number.isFinite(opts.limit) && (opts.limit as number) > 0
      ? Math.floor(opts.limit as number)
      : lite
        ? CRM_ACCOUNTS_LITE_LIMIT
        : CRM_ACCOUNTS_FULL_LIMIT;
  const limit = Math.min(requested, 500);
  params.push(limit + 1);
  const rows = await queryRows(
    sql,
    `SELECT ${selectList(cols)}
     FROM public.nte_customer
     WHERE ${where.join(" AND ")}
     ORDER BY ${ident(cols.name)} ASC NULLS LAST, ${ident(cols.id)} ASC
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
  const sliced = sliceLiteList(accounts, limit);
  return { accounts: sliced.rows, truncated: sliced.truncated, limit: limit, lite: lite };
  }, { inform: true });
}

export async function listCrmAccounts(opts: { tenantId: string; q?: string | null; limit?: number; lite?: boolean }): Promise<CrmAccount[]> {
  return (await listCrmAccountsPage(opts)).accounts;
}

export async function getCrmAccount(opts: { tenantId: string; nteCustomerId: string }): Promise<CrmAccount | null> {
  const nteCustomerId = textField(opts.nteCustomerId);
  if (!nteCustomerId) return null;
  return wrapCrmDb("public.nte_customer", "SELECT", async function () {
  const sql = getCrmAccountsSql();
  const cols = await loadAccountColumns(sql);
  const params: unknown[] = [nteCustomerId];
  const where = [ident(cols.id) + "::text = $1", tenantWhere(cols, crmTenantMatchers(opts.tenantId), params)];
  const rows = await queryRows(
    sql,
    `SELECT ${selectList(cols)}
     FROM public.nte_customer
     WHERE ${where.join(" AND ")}
     LIMIT 1`,
    params
  );
  return rows.length ? mapCrmAccountRow(rows[0]) : null;
  }, { inform: true });
}
