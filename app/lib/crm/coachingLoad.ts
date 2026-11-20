/**
 * Ask Mike CRM manager coaching — server load.
 * Reuses book-scoped crm_opportunities, crm_activities last-touch, Today follow-ups,
 * and crm_user_salesman mappings for salesperson names.
 * Probe only. Never CREATE/ALTER. Never touch NTE_*. Not a pay object.
 */

import { NextResponse } from "next/server";
import { loadTenantCrmSalesmanRows } from "../auth/crmSalesmanAdminStore";
import { getSql } from "../db";
import { requireCrmAccountsApi } from "./accountsAuth";
import { listCrmTodayFollowUps } from "./activitiesMvp";
import { crmLocalIsoDate } from "./activitiesMvpModel";
import {
  buildCrmCoaching,
  canViewCrmCoaching,
  CRM_COACHING_STALE_DAYS,
  type CrmCoachingPayload,
} from "./coachingModel";
import {
  groupCrmUserSalesmanRows,
  listTenantSalespeople,
  type CrmDirectoryUser,
} from "./inactivityExceptionsModel";
import { listCrmOpportunities } from "./opportunities";
import { parseStaleDays } from "./stalePipeline";
import { attachStalePipeline } from "./stalePipelineLoad";
import { coachingIdentityTenantTag } from "./salespersonIdentity";
import { crmPageError } from "./schemaErrors";

export {
  CRM_COACHING_API,
  CRM_COACHING_HREF,
  CRM_COACHING_STALE_DAYS,
  buildCrmCoaching,
  canViewCrmCoaching,
} from "./coachingModel";
export type { CrmCoachingPayload } from "./coachingModel";

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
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

async function loadBookSalespeople(tenantId: string) {
  const mappingRows = await loadTenantCrmSalesmanRows(tenantId);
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
  return listTenantSalespeople(mappings, users);
}

export async function loadCrmCoaching(opts: {
  tenantId: string;
  scope: import("../auth/crmRoles").CrmBookScope;
  staleDays?: unknown;
  now?: Date;
}): Promise<CrmCoachingPayload> {
  const asOf = crmLocalIsoDate(opts.now);
  const staleDays = parseStaleDays(opts.staleDays, CRM_COACHING_STALE_DAYS);
  const listed = await listCrmOpportunities({ tenantId: opts.tenantId, scope: opts.scope });
  const opportunities = await attachStalePipeline(listed.opportunities, {
    tenantId: opts.tenantId,
    scope: opts.scope,
    days: staleDays,
    asOf: asOf,
  });
  let followUps: Awaited<ReturnType<typeof listCrmTodayFollowUps>>["followUps"] = [];
  try {
    const today = await listCrmTodayFollowUps({
      tenantId: opts.tenantId,
      asOf: asOf,
      due: "all",
      limit: 200,
      scope: opts.scope,
    });
    followUps = today.followUps;
  } catch {
    followUps = [];
  }
  let salespeople: Awaited<ReturnType<typeof loadBookSalespeople>> = [];
  try {
    salespeople = await loadBookSalespeople(opts.tenantId);
  } catch {
    salespeople = [];
  }
  return buildCrmCoaching({
    opportunities: opportunities,
    followUps: followUps,
    salespeople: salespeople,
    scope: opts.scope,
    staleDays: staleDays,
    asOf: asOf,
    now: opts.now,
    tenantCompanyTag: coachingIdentityTenantTag({ tenantId: opts.tenantId }),
  });
}

export async function loadCrmCoachingSafe(opts: {
  tenantId: string;
  scope: import("../auth/crmRoles").CrmBookScope;
  staleDays?: unknown;
}): Promise<{ data: CrmCoachingPayload | null; error: string }> {
  try {
    return { data: await loadCrmCoaching(opts), error: "" };
  } catch (e: unknown) {
    return { data: null, error: crmPageError(e, "Failed to load coaching workspace") };
  }
}

export async function requireCrmCoachingApi(request?: Request): Promise<
  | { ok: true; tenantId: string; userId: string; username: string; isMaster: boolean; scope: import("../auth/crmRoles").CrmBookScope }
  | { ok: false; response: NextResponse }
> {
  const gated = await requireCrmAccountsApi(request);
  if (!gated.ok) return gated;
  if (!canViewCrmCoaching(gated.scope)) {
    return { ok: false, response: NextResponse.json({ error: "Manager or master only" }, { status: 403 }) };
  }
  return gated;
}
