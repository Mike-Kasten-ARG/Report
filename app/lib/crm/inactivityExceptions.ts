/**
 * CRM #6 manager inactivity exceptions.
 * Salespeople: public.crm_user_salesman on BI DATABASE_URL (one row per slsman).
 * Book: nte_so_h.slsman → DISTINCT cust_num (Inform text).
 * Week notes: public.crm_activities.account_cust_num on CRM_DATABASE_URL
 * (skip UUID leftovers). Inactive when book ∩ week cust_nums is empty.
 * Tenant week = date_trunc('week', now() AT TIME ZONE America/New_York).
 * Hermes smoke (do not hardcode): master slsman=* is silent; YB H≈97 / CT≈1
 * with 0 week notes → both inactive. BI + CRM DBs cannot SQL-join in one query.
 * Probe only. Never CREATE/ALTER. Never touch NTE_*. Not a pay object.
 */

import { NextResponse } from "next/server";
import { canViewCrmManagerExceptions, nteCompanyTagForBook, uniqueSalesmanKeys } from "../auth/crmRoles";
import { loadSoCustomerNums } from "../auth/crmRolesStore";
import { loadTenantCrmSalesmanRows } from "../auth/crmSalesmanAdminStore";
import { getSql } from "../db";
import { requireCrmAccountsApi } from "./accountsAuth";
import { crmTenantMatchers, isUuidText } from "./accountsModel";
import { CRM_ACTIVITIES_TABLE, CRM_TODAY_TZ } from "./activitiesMvpModel";
import { getCrmSql } from "./db";
import {
  buildInactivityPayload,
  crmTenantWeek,
  groupCrmUserSalesmanRows,
  listTenantSalespeople,
  type CrmDirectoryUser,
  type CrmInactivityPayload,
} from "./inactivityExceptionsModel";
import { crmErrorText, requireCrmTable, wrapCrmDb } from "./schemaErrors";

export {
  CRM_INACTIVITY_API,
  CRM_TENANT_WEEK_STARTS_ON,
  CRM_TENANT_WEEK_TZ,
  buildInactivityPayload,
  canViewCrmManagerExceptions,
  crmTenantWeek,
} from "./inactivityExceptionsModel";
export type { CrmInactivityPayload, CrmSalespersonException, CrmTenantWeek } from "./inactivityExceptionsModel";

const TENANT_CANDIDATES = ["tenant_id", "tenant"];
const ACCOUNT_CANDIDATES = ["account_cust_num", "customer_id", "nte_customer_id", "account_id"];
const CREATED_AT_CANDIDATES = ["created_at", "createdat", "inserted_at"];

function ident(name: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
    throw new Error("Invalid crm_activities column");
  }
  return name;
}

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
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
    throw new Error("public.crm_activities is missing " + label + " (tried " + candidates.join(", ") + ")");
  }
  return col;
}

async function queryRows(sql: any, query: string, params: unknown[] = []): Promise<Record<string, unknown>[]> {
  const result = typeof sql.query === "function" ? await sql.query(query, params) : await sql(query, params);
  if (Array.isArray(result)) return result as Record<string, unknown>[];
  if (result && Array.isArray(result.rows)) return result.rows as Record<string, unknown>[];
  return [];
}

async function loadActivityWeekColumns(
  sql: any
): Promise<{ tenant: string; accountCustNum: string | null; createdAt: string }> {
  await requireCrmTable(sql, CRM_ACTIVITIES_TABLE, "SELECT");
  const rows = await queryRows(
    sql,
    `SELECT column_name
       FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'crm_activities'`
  );
  const available = new Set<string>();
  for (let i = 0; i < rows.length; i++) {
    const name = text(rows[i].column_name).toLowerCase();
    if (name) available.add(name);
  }
  return {
    tenant: requireColumn(available, TENANT_CANDIDATES, "tenant_id"),
    accountCustNum: pickColumn(available, ACCOUNT_CANDIDATES),
    createdAt: requireColumn(available, CREATED_AT_CANDIDATES, "created_at"),
  };
}

function tenantInSql(tenantCol: string, matchers: string[], params: unknown[]): string {
  if (!matchers.length) return "TRUE";
  const placeholders: string[] = [];
  for (let i = 0; i < matchers.length; i++) {
    params.push(matchers[i]);
    placeholders.push("$" + params.length);
  }
  return "TRIM(" + ident(tenantCol) + "::text) IN (" + placeholders.join(", ") + ")";
}

async function listWeekActivityCustNums(opts: { tenantId: string; weekStart: string }): Promise<string[]> {
  return wrapCrmDb(CRM_ACTIVITIES_TABLE, "SELECT", async function () {
    const sql = getCrmSql();
    const cols = await loadActivityWeekColumns(sql);
    if (!cols.accountCustNum) return [];
    const params: unknown[] = [];
    const tenantSql = tenantInSql(cols.tenant, crmTenantMatchers(opts.tenantId), params);
    params.push(opts.weekStart);
    const startPlaceholder = "$" + params.length + "::date";
    const where = [
      tenantSql,
      ident(cols.createdAt) + " >= (" + startPlaceholder + " AT TIME ZONE '" + CRM_TODAY_TZ + "')",
      ident(cols.createdAt) + " < ((" + startPlaceholder + " + 7) AT TIME ZONE '" + CRM_TODAY_TZ + "')",
      "NULLIF(TRIM(" + ident(cols.accountCustNum) + "::text), '') IS NOT NULL",
    ];
    const rows = await queryRows(
      sql,
      `SELECT DISTINCT TRIM(${ident(cols.accountCustNum)}::text) AS account_cust_num
         FROM ${CRM_ACTIVITIES_TABLE}
        WHERE ${where.join(" AND ")}`,
      params
    );
    const out: string[] = [];
    for (let i = 0; i < rows.length; i++) {
      const num = text(rows[i].account_cust_num);
      if (!num || isUuidText(num)) continue;
      out.push(num);
    }
    return out;
  });
}

async function loadBooksBySlsman(opts: { salesmanKeys: string[]; companyTag: string | null }): Promise<Record<string, string[]>> {
  const codes = uniqueSalesmanKeys(opts.salesmanKeys);
  const out: Record<string, string[]> = {};
  for (let i = 0; i < codes.length; i++) out[codes[i].toLowerCase()] = [];
  if (!codes.length || !opts.companyTag) return out;
  const settled = await Promise.all(
    codes.map(function (code) {
      return loadSoCustomerNums({ salesmanKeys: [code], companyTag: opts.companyTag });
    })
  );
  for (let i = 0; i < codes.length; i++) {
    out[codes[i].toLowerCase()] = settled[i];
  }
  return out;
}

function boolish(value: unknown): boolean {
  if (value === true || value === 1) return true;
  const s = text(value).toLowerCase();
  return s === "t" || s === "true" || s === "1" || s === "yes" || s === "y";
}

async function loadDirectoryUsers(userIds: string[]): Promise<CrmDirectoryUser[]> {
  const ids: string[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < userIds.length; i++) {
    const id = text(userIds[i]);
    if (!id || seen[id]) continue;
    seen[id] = true;
    ids.push(id);
  }
  if (!ids.length) return [];
  const sql = getSql();
  const list = ids.join("\u001f");
  const rows = await sql`
    SELECT id, username, is_master, active
    FROM public.users
    WHERE CAST(id AS text) IN (
      SELECT TRIM(x)
      FROM unnest(string_to_array(${list}::text, chr(31))) AS x
      WHERE NULLIF(TRIM(x), '') IS NOT NULL
    )
  `;
  const out: CrmDirectoryUser[] = [];
  if (!Array.isArray(rows)) return out;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i] as Record<string, unknown>;
    const id = text(row.id);
    const username = text(row.username);
    if (!id) continue;
    out.push({
      id: id,
      username: username || id,
      isMaster: boolish(row.is_master),
      active: row.active == null ? true : boolish(row.active),
    });
  }
  return out;
}

export async function loadCrmInactivityExceptions(opts: { tenantId: string; now?: Date }): Promise<CrmInactivityPayload> {
  const week = crmTenantWeek(opts.now);
  const mappingRows = await loadTenantCrmSalesmanRows(opts.tenantId);
  const mappings = groupCrmUserSalesmanRows(
    mappingRows.map(function (row) {
      return { userId: row.userId, slsman: row.slsman, role: row.role };
    })
  );
  const users = await loadDirectoryUsers(
    mappings.map(function (row) {
      return row.userId;
    })
  );
  const salespeople = listTenantSalespeople(mappings, users);
  const companyTag = nteCompanyTagForBook({ tenantId: opts.tenantId });
  const codes: string[] = [];
  for (let i = 0; i < salespeople.length; i++) {
    const sls = salespeople[i].slsman;
    for (let j = 0; j < sls.length; j++) codes.push(sls[j]);
  }
  const books = await loadBooksBySlsman({ salesmanKeys: codes, companyTag: companyTag });
  const withBooks = salespeople.map(function (person) {
    const book: string[] = [];
    const seen: Record<string, boolean> = {};
    for (let i = 0; i < person.slsman.length; i++) {
      const rows = books[person.slsman[i].toLowerCase()] || [];
      for (let j = 0; j < rows.length; j++) {
        const key = rows[j].toLowerCase();
        if (!key || seen[key]) continue;
        seen[key] = true;
        book.push(rows[j]);
      }
    }
    return { ...person, bookCustNums: book };
  });
  const weekCustNums = await listWeekActivityCustNums({ tenantId: opts.tenantId, weekStart: week.weekStart });
  return buildInactivityPayload({ week: week, salespeople: withBooks, weekCustNums: weekCustNums });
}

export async function loadCrmInactivityExceptionsSafe(tenantId: string): Promise<{
  data: CrmInactivityPayload | null;
  error: string;
}> {
  try {
    return { data: await loadCrmInactivityExceptions({ tenantId: tenantId }), error: "" };
  } catch (e: unknown) {
    return { data: null, error: crmErrorText(e, "Failed to load inactivity exceptions") };
  }
}

export async function requireCrmManagerExceptionsApi(): Promise<
  | { ok: true; tenantId: string; userId: string; username: string; isMaster: boolean; scope: import("../auth/crmRoles").CrmBookScope }
  | { ok: false; response: NextResponse }
> {
  const gated = await requireCrmAccountsApi();
  if (!gated.ok) return gated;
  if (!canViewCrmManagerExceptions(gated.scope)) {
    return { ok: false, response: NextResponse.json({ error: "Manager or master only" }, { status: 403 }) };
  }
  return gated;
}
