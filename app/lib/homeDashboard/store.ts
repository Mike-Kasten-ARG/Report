import { getSql } from "../db";
import { isUuid } from "../dashboards/ids";

function isPermissionError(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("permission denied") >= 0;
}

function isMissingRelation(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("does not exist") >= 0 || msg.indexOf("undefined table") >= 0;
}

export function homeDashboardDbSetupError(e: any) {
  const msg = e && e.message ? String(e.message) : "database write failed";
  if (msg.indexOf("TODO(backend)") === 0) return msg;
  return (
    "TODO(backend): create public.user_home_dashboards as the database owner (see app/lib/homeDashboard/schema.sql), then GRANT SELECT/INSERT/UPDATE/DELETE to the app role. " +
    msg
  );
}

function requireOwnerId(value: unknown): string {
  const id = String(value || "").trim();
  if (!id) throw new Error("Sign in is required to persist a home screen");
  return id.slice(0, 80);
}

function relPresent(value: unknown) {
  return value === true || value === "t" || value === "true";
}

export async function ensureHomeDashboardSchema() {
  const sql = getSql();
  let hasTable = false;
  try {
    const rows = await sql`
      SELECT (
        to_regclass('public.user_home_dashboards') IS NOT NULL
        OR EXISTS (
          SELECT 1 FROM information_schema.tables
          WHERE table_schema = 'public' AND table_name = 'user_home_dashboards'
        )
      ) AS present
    `;
    hasTable = relPresent(rows && rows[0] && (rows[0] as { present?: unknown }).present);
  } catch (probeErr: any) {
    if (isPermissionError(probeErr) && !isMissingRelation(probeErr)) {
      throw new Error(homeDashboardDbSetupError(probeErr));
    }
    throw probeErr;
  }
  if (hasTable) return;

  try {
    await sql`
      CREATE TABLE IF NOT EXISTS public.user_home_dashboards (
        tenant_id uuid NOT NULL REFERENCES public.tenants(id),
        user_id text NOT NULL,
        dashboard_id uuid NOT NULL,
        updated_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (tenant_id, user_id)
      )
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS user_home_dashboards_dashboard_idx
      ON public.user_home_dashboards (tenant_id, dashboard_id)
    `;
  } catch (e: any) {
    if (isPermissionError(e)) {
      throw new Error(homeDashboardDbSetupError(e));
    }
    throw e;
  }
}

export type HomeDashboardPref = {
  dashboardId: string;
  updatedAt: string;
};

function iso(value: unknown): string {
  if (value instanceof Date && !isNaN(value.getTime())) return value.toISOString();
  const d = new Date(String(value || ""));
  if (!isNaN(d.getTime())) return d.toISOString();
  return new Date().toISOString();
}

export async function getHomeDashboardId(tenantId: string, userId: string): Promise<string | null> {
  const row = await getHomeDashboardPref(tenantId, userId);
  return row ? row.dashboardId : null;
}

export async function getHomeDashboardPref(tenantId: string, userId: string): Promise<HomeDashboardPref | null> {
  if (!isUuid(tenantId)) throw new Error("Select a tenant");
  const owner = requireOwnerId(userId);
  await ensureHomeDashboardSchema();
  const sql = getSql();
  try {
    const rows = await sql`
      SELECT dashboard_id, updated_at
      FROM public.user_home_dashboards
      WHERE tenant_id = ${tenantId}::uuid
        AND user_id = ${owner}
      LIMIT 1
    `;
    const row = rows && rows[0];
    if (!row) return null;
    const dashboardId = String(row.dashboard_id || "").trim();
    if (!isUuid(dashboardId)) return null;
    return { dashboardId: dashboardId, updatedAt: iso(row.updated_at) };
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(homeDashboardDbSetupError(e));
    }
    throw e;
  }
}

/** List/login stay up even when the home-screen table is not created yet. */
export async function getHomeDashboardIdSafe(tenantId: string, userId: string): Promise<string | null> {
  try {
    return await getHomeDashboardId(tenantId, userId);
  } catch {
    return null;
  }
}

export async function setHomeDashboard(opts: {
  tenantId: string;
  userId: string;
  dashboardId: unknown;
}): Promise<HomeDashboardPref> {
  if (!isUuid(opts.tenantId)) throw new Error("Select a tenant");
  const owner = requireOwnerId(opts.userId);
  const dashboardId = String(opts.dashboardId || "").trim();
  if (!isUuid(dashboardId)) throw new Error("dashboardId must be a dashboard id");
  await ensureHomeDashboardSchema();
  const sql = getSql();
  try {
    const rows = await sql`
      INSERT INTO public.user_home_dashboards (tenant_id, user_id, dashboard_id, updated_at)
      VALUES (
        ${opts.tenantId}::uuid,
        ${owner},
        ${dashboardId}::uuid,
        now()
      )
      ON CONFLICT (tenant_id, user_id)
      DO UPDATE SET dashboard_id = EXCLUDED.dashboard_id, updated_at = now()
      RETURNING dashboard_id, updated_at
    `;
    const row = rows && rows[0];
    return {
      dashboardId: dashboardId,
      updatedAt: row ? iso(row.updated_at) : new Date().toISOString(),
    };
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(homeDashboardDbSetupError(e));
    }
    throw e;
  }
}

export async function clearHomeDashboard(tenantId: string, userId: string): Promise<void> {
  if (!isUuid(tenantId)) throw new Error("Select a tenant");
  const owner = requireOwnerId(userId);
  await ensureHomeDashboardSchema();
  const sql = getSql();
  try {
    await sql`
      DELETE FROM public.user_home_dashboards
      WHERE tenant_id = ${tenantId}::uuid
        AND user_id = ${owner}
    `;
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(homeDashboardDbSetupError(e));
    }
    throw e;
  }
}

export async function clearHomeDashboardSafe(tenantId: string, userId: string): Promise<void> {
  try {
    await clearHomeDashboard(tenantId, userId);
  } catch {
    // Login must never fail because a stale row could not be cleared.
  }
}
