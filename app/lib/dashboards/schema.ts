import { getSql } from "../db";
import { newId, isUuid } from "./ids";
import { emptyLayout, normalizeLayout, normalizeName, normalizeScope } from "./normalize";
import type { DashboardLayout, DashboardListItem, DashboardScope, SavedDashboard } from "./types";
import { DASHBOARD_LIST_MAX } from "./types";

function isPermissionError(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("permission denied") >= 0;
}

function isMissingRelation(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("does not exist") >= 0 || msg.indexOf("undefined table") >= 0;
}

export function dashboardsDbSetupError(e: any) {
  const msg = e && e.message ? String(e.message) : "database write failed";
  if (msg.indexOf("TODO(backend)") === 0) return msg;
  return (
    "TODO(backend): create public.mike_dashboards as the database owner (see app/lib/dashboards/schema.sql), then GRANT SELECT/INSERT/UPDATE/DELETE to the app role. " +
    msg
  );
}

function requireOwnerId(value: unknown): string {
  const id = String(value || "").trim();
  if (!id) throw new Error("Sign in is required to save dashboards");
  return id.slice(0, 80);
}

function relPresent(value: unknown) {
  return value === true || value === "t" || value === "true";
}

export async function ensureDashboardsSchema() {
  const sql = getSql();
  let hasDashboards = false;
  try {
    const rows = await sql`
      SELECT (
        to_regclass('public.mike_dashboards') IS NOT NULL
        OR EXISTS (
          SELECT 1 FROM information_schema.tables
          WHERE table_schema = 'public' AND table_name = 'mike_dashboards'
        )
      ) AS present
    `;
    hasDashboards = relPresent(rows && rows[0] && (rows[0] as { present?: unknown }).present);
  } catch (probeErr: any) {
    if (isPermissionError(probeErr) && !isMissingRelation(probeErr)) {
      throw new Error(dashboardsDbSetupError(probeErr));
    }
    throw probeErr;
  }
  if (hasDashboards) return;

  try {
    await sql`
      CREATE TABLE IF NOT EXISTS public.mike_dashboards (
        id uuid PRIMARY KEY,
        tenant_id uuid NOT NULL REFERENCES public.tenants(id),
        created_by text NOT NULL,
        owner_username text,
        name text NOT NULL,
        layout jsonb NOT NULL DEFAULT '{}'::jsonb,
        scope text NOT NULL DEFAULT 'user',
        pinned boolean NOT NULL DEFAULT false,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT mike_dashboards_scope_chk CHECK (scope IN ('user', 'tenant'))
      )
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS mike_dashboards_tenant_owner_updated_idx
      ON public.mike_dashboards (tenant_id, created_by, updated_at DESC)
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS mike_dashboards_tenant_scope_updated_idx
      ON public.mike_dashboards (tenant_id, scope, pinned DESC, updated_at DESC)
    `;
  } catch (e: any) {
    if (isPermissionError(e)) {
      throw new Error(dashboardsDbSetupError(e));
    }
    throw e;
  }
}

function boolish(value: unknown) {
  return value === true || value === "t" || value === "true";
}

function iso(value: unknown): string {
  if (value instanceof Date && !isNaN(value.getTime())) return value.toISOString();
  const d = new Date(String(value || ""));
  if (!isNaN(d.getTime())) return d.toISOString();
  return new Date().toISOString();
}

function rowToSaved(row: any, viewerUserId: string): SavedDashboard {
  const layout = normalizeLayout(row && row.layout);
  const createdBy = String((row && row.created_by) || "").trim();
  const scope = normalizeScope(row && row.scope);
  const mine = !!(createdBy && createdBy === viewerUserId);
  return {
    id: String(row.id),
    tenantId: String(row.tenant_id),
    name: String(row.name || "Untitled dashboard"),
    layout: layout,
    scope: scope,
    pinned: boolish(row && row.pinned),
    createdBy: createdBy || null,
    ownerUsername: row.owner_username ? String(row.owner_username) : null,
    mine: mine,
    canWrite: mine || scope === "tenant",
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}

function toListItem(saved: SavedDashboard): DashboardListItem {
  return {
    id: saved.id,
    name: saved.name,
    scope: saved.scope,
    pinned: saved.pinned,
    widgetCount: saved.layout.widgets.length,
    askLinkCount: saved.layout.askLinks.length,
    createdBy: saved.createdBy,
    ownerUsername: saved.ownerUsername,
    mine: saved.mine,
    canWrite: saved.canWrite,
    createdAt: saved.createdAt,
    updatedAt: saved.updatedAt,
  };
}

export async function listDashboards(tenantId: string, userId: string): Promise<DashboardListItem[]> {
  if (!isUuid(tenantId)) throw new Error("Select a tenant");
  const owner = requireOwnerId(userId);
  await ensureDashboardsSchema();
  const sql = getSql();
  try {
    const rows = await sql`
      SELECT id, tenant_id, name, layout, scope, pinned, created_by, owner_username, created_at, updated_at
      FROM public.mike_dashboards
      WHERE tenant_id = ${tenantId}::uuid
        AND (created_by = ${owner} OR scope = 'tenant')
      ORDER BY pinned DESC, updated_at DESC
      LIMIT ${DASHBOARD_LIST_MAX}
    `;
    const out: DashboardListItem[] = [];
    for (let i = 0; i < rows.length; i++) out.push(toListItem(rowToSaved(rows[i], owner)));
    return out;
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(dashboardsDbSetupError(e));
    }
    throw e;
  }
}

export async function getDashboard(
  tenantId: string,
  id: string,
  userId: string,
  opts?: { forWrite?: boolean }
): Promise<SavedDashboard | null> {
  if (!isUuid(tenantId) || !isUuid(id)) return null;
  const owner = requireOwnerId(userId);
  await ensureDashboardsSchema();
  const sql = getSql();
  try {
    const rows =
      opts && opts.forWrite
        ? await sql`
            SELECT id, tenant_id, name, layout, scope, pinned, created_by, owner_username, created_at, updated_at
            FROM public.mike_dashboards
            WHERE id = ${id}::uuid
              AND tenant_id = ${tenantId}::uuid
              AND (created_by = ${owner} OR scope = 'tenant')
            LIMIT 1
          `
        : await sql`
            SELECT id, tenant_id, name, layout, scope, pinned, created_by, owner_username, created_at, updated_at
            FROM public.mike_dashboards
            WHERE id = ${id}::uuid
              AND tenant_id = ${tenantId}::uuid
              AND (created_by = ${owner} OR scope = 'tenant')
            LIMIT 1
          `;
    return rows && rows[0] ? rowToSaved(rows[0], owner) : null;
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(dashboardsDbSetupError(e));
    }
    throw e;
  }
}

export async function createDashboard(opts: {
  tenantId: string;
  userId: string;
  username?: string | null;
  name: string;
  layout: DashboardLayout;
  scope?: DashboardScope;
  pinned?: boolean;
}): Promise<SavedDashboard> {
  if (!isUuid(opts.tenantId)) throw new Error("Select a tenant");
  const owner = requireOwnerId(opts.userId);
  await ensureDashboardsSchema();
  const id = newId();
  const name = normalizeName(opts.name);
  const layout = normalizeLayout(opts.layout || emptyLayout());
  const layoutJson = JSON.stringify(layout);
  const ownerUsername = opts.username ? String(opts.username).trim().slice(0, 80) : null;
  const scope = normalizeScope(opts.scope);
  const pinned = opts.pinned === true;
  const sql = getSql();
  try {
    const rows = await sql`
      INSERT INTO public.mike_dashboards (
        id, tenant_id, created_by, owner_username, name, layout, scope, pinned, created_at, updated_at
      ) VALUES (
        ${id}::uuid,
        ${opts.tenantId}::uuid,
        ${owner},
        ${ownerUsername},
        ${name},
        ${layoutJson}::jsonb,
        ${scope},
        ${pinned},
        now(),
        now()
      )
      RETURNING id, tenant_id, name, layout, scope, pinned, created_by, owner_username, created_at, updated_at
    `;
    return rowToSaved(rows[0], owner);
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(dashboardsDbSetupError(e));
    }
    throw e;
  }
}

export async function updateDashboard(opts: {
  tenantId: string;
  userId: string;
  id: string;
  name?: string;
  layout?: DashboardLayout;
  scope?: DashboardScope;
  pinned?: boolean;
}): Promise<SavedDashboard | null> {
  const existing = await getDashboard(opts.tenantId, opts.id, opts.userId, { forWrite: true });
  if (!existing) return null;
  const owner = requireOwnerId(opts.userId);
  const name = opts.name != null ? normalizeName(opts.name, existing.name) : existing.name;
  const layout = opts.layout != null ? normalizeLayout(opts.layout) : existing.layout;
  const pinned = opts.pinned != null ? opts.pinned === true : existing.pinned;
  const scope =
    opts.scope != null && existing.mine ? normalizeScope(opts.scope) : existing.scope;
  const layoutJson = JSON.stringify(layout);
  const sql = getSql();
  try {
    const rows = await sql`
      UPDATE public.mike_dashboards
      SET name = ${name},
          layout = ${layoutJson}::jsonb,
          scope = ${scope},
          pinned = ${pinned},
          updated_at = now()
      WHERE id = ${opts.id}::uuid
        AND tenant_id = ${opts.tenantId}::uuid
        AND (created_by = ${owner} OR scope = 'tenant')
      RETURNING id, tenant_id, name, layout, scope, pinned, created_by, owner_username, created_at, updated_at
    `;
    return rows && rows[0] ? rowToSaved(rows[0], owner) : null;
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(dashboardsDbSetupError(e));
    }
    throw e;
  }
}

export async function deleteDashboard(tenantId: string, id: string, userId: string): Promise<boolean> {
  if (!isUuid(tenantId) || !isUuid(id)) return false;
  const owner = requireOwnerId(userId);
  await ensureDashboardsSchema();
  const sql = getSql();
  try {
    const rows = await sql`
      DELETE FROM public.mike_dashboards
      WHERE id = ${id}::uuid
        AND tenant_id = ${tenantId}::uuid
        AND (created_by = ${owner} OR scope = 'tenant')
      RETURNING id
    `;
    return !!(rows && rows[0]);
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(dashboardsDbSetupError(e));
    }
    throw e;
  }
}
