/**
 * CRM #6 manager inactivity exceptions.
 * Salespeople: public.crm_user_salesman on BI DATABASE_URL.
 * Activities this week: public.crm_activities on CRM_DATABASE_URL.
 * Probe only. Never CREATE/ALTER. Never touch NTE_*. Not a pay object.
 */

import { NextResponse } from "next/server";
import { canViewCrmManagerExceptions } from "../auth/crmRoles";
import { loadTenantCrmSalesmanRows } from "../auth/crmSalesmanAdminStore";
import { getSql } from "../db";
import { requireCrmAccountsApi } from "./accountsAuth";
import { crmTenantMatchers } from "./accountsModel";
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
const CREATED_BY_CANDIDATES = ["created_by", "createdby", "author"];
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

async function loadActivityWeekColumns(sql: any): Promise<{ tenant: string; createdBy: string | null; createdAt: string }> {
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
    createdBy: pickColumn(available, CREATED_BY_CANDIDATES),
    createdAt: requireColumn(available, CREATED_AT_CANDIDATES, "created_at"),
  };
}

function tenantInSql(tenantCol: string, matchers: string[], params: unknown[]): string {
  if (!matchers.length) throw new Error("Select a tenant");
  const placeholders: string[] = [];
  for (let i = 0; i < matchers.length; i++) {
    params.push(matchers[i]);
    placeholders.push("$" + params.length);
  }
  return "TRIM(" + ident(tenantCol) + "::text) IN (" + placeholders.join(", ") + ")";
}

async function listActivityAuthorsThisWeek(opts: { tenantId: string; weekStart: string }): Promise<string[]> {
  return wrapCrmDb(CRM_ACTIVITIES_TABLE, "SELECT", async function () {
    const sql = getCrmSql();
    const cols = await loadActivityWeekColumns(sql);
    if (!cols.createdBy) return [];
    const params: unknown[] = [];
    const tenantSql = tenantInSql(cols.tenant, crmTenantMatchers(opts.tenantId), params);
    params.push(opts.weekStart);
    const startPlaceholder = "$" + params.length + "::date";
    const where = [
      tenantSql,
      ident(cols.createdAt) + " >= (" + startPlaceholder + " AT TIME ZONE '" + CRM_TODAY_TZ + "')",
      ident(cols.createdAt) + " < ((" + startPlaceholder + " + 7) AT TIME ZONE '" + CRM_TODAY_TZ + "')",
      "NULLIF(TRIM(" + ident(cols.createdBy) + "::text), '') IS NOT NULL",
    ];
    const rows = await queryRows(
      sql,
      `SELECT DISTINCT TRIM(${ident(cols.createdBy)}::text) AS created_by
         FROM ${CRM_ACTIVITIES_TABLE}
        WHERE ${where.join(" AND ")}`,
      params
    );
    const out: string[] = [];
    for (let i = 0; i < rows.length; i++) {
      const author = text(rows[i].created_by);
      if (author) out.push(author);
    }
    return out;
  });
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
  const authors = await listActivityAuthorsThisWeek({ tenantId: opts.tenantId, weekStart: week.weekStart });
  return buildInactivityPayload({ week: week, salespeople: salespeople, authors: authors });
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

export async function requireCrmManagerExceptionsApi(request?: Request): Promise<
  | { ok: true; tenantId: string; userId: string; username: string; isMaster: boolean; scope: import("../auth/crmRoles").CrmBookScope }
  | { ok: false; response: NextResponse }
> {
  const gated = await requireCrmAccountsApi(request);
  if (!gated.ok) return gated;
  if (!canViewCrmManagerExceptions(gated.scope)) {
    return { ok: false, response: NextResponse.json({ error: "Manager or master only" }, { status: 403 }) };
  }
  return gated;
}
