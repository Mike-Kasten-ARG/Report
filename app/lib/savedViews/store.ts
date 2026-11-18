import { todoSetupMessage } from "../auth/setupHttpCopy";
import { getSql } from "../db";
import { isUuid, newId } from "../dashboards/ids";
import {
  normalizeHiddenKeys,
  normalizePageSize,
  normalizeSavedView,
  normalizeSavedViews,
  normalizeSortDir,
  normalizeViewId,
  requireViewId,
  requireViewName,
} from "./normalize";
import { TABLE_VIEW_LIST_MAX, type SavedTableViewPayload, type SavedTableViewRow } from "./types";

function isPermissionError(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("permission denied") >= 0;
}

function isMissingRelation(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("does not exist") >= 0 || msg.indexOf("undefined table") >= 0;
}

export const SAVED_VIEWS_SETUP_TODO =
  "TODO(backend): create public.mike_table_views as the database owner (see app/lib/savedViews/schema.sql), then GRANT SELECT/INSERT/UPDATE/DELETE to the app role.";

export const SAVED_VIEWS_SETUP_PUBLIC =
  "Saved views aren't available yet. An administrator needs to finish setup.";

export function savedViewsDbSetupError(e?: any) {
  const msg = e && e.message ? String(e.message) : "";
  return todoSetupMessage(msg, SAVED_VIEWS_SETUP_TODO);
}

function requireOwnerId(value: unknown): string {
  const id = String(value || "").trim();
  if (!id) throw new Error("Sign in is required to save table views");
  return id.slice(0, 80);
}

function relPresent(value: unknown) {
  return value === true || value === "t" || value === "true";
}

function iso(value: unknown): string {
  if (value instanceof Date && !isNaN(value.getTime())) return value.toISOString();
  const d = new Date(String(value || ""));
  if (!isNaN(d.getTime())) return d.toISOString();
  return new Date().toISOString();
}

function rowToSaved(row: any): SavedTableViewRow {
  const hidden = normalizeSavedView(
    {
      name: row && row.name,
      hiddenKeys: row && row.hidden_keys,
      sortKey: row && row.sort_key,
      sortDir: row && row.sort_dir,
      pageSize: row && row.page_size,
      q: row && row.q,
    },
    20
  );
  return {
    id: String(row.id),
    viewId: normalizeViewId(row && row.view_id),
    name: hidden ? hidden.name : String((row && row.name) || "View"),
    hiddenKeys: hidden ? hidden.hiddenKeys : [],
    sortKey: hidden ? hidden.sortKey : null,
    sortDir: hidden ? hidden.sortDir : "asc",
    pageSize: hidden ? hidden.pageSize : 20,
    q: hidden ? hidden.q : "",
    createdAt: iso(row && row.created_at),
    updatedAt: iso(row && row.updated_at),
  };
}

export async function ensureSavedViewsSchema() {
  const sql = getSql();
  let hasViews = false;
  try {
    const rows = await sql`
      SELECT (
        to_regclass('public.mike_table_views') IS NOT NULL
        OR EXISTS (
          SELECT 1 FROM information_schema.tables
          WHERE table_schema = 'public' AND table_name = 'mike_table_views'
        )
      ) AS present
    `;
    hasViews = relPresent(rows && rows[0] && (rows[0] as { present?: unknown }).present);
  } catch (probeErr: any) {
    if (isPermissionError(probeErr) && !isMissingRelation(probeErr)) {
      throw new Error(savedViewsDbSetupError(probeErr));
    }
    throw probeErr;
  }
  if (hasViews) return;

  try {
    await sql`
      CREATE TABLE IF NOT EXISTS public.mike_table_views (
        id uuid PRIMARY KEY,
        tenant_id uuid NOT NULL REFERENCES public.tenants(id),
        user_id text NOT NULL,
        view_id text NOT NULL,
        name text NOT NULL,
        hidden_keys jsonb NOT NULL DEFAULT '[]'::jsonb,
        sort_key text,
        sort_dir text NOT NULL DEFAULT 'asc',
        page_size integer NOT NULL DEFAULT 20,
        q text NOT NULL DEFAULT '',
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT mike_table_views_sort_dir_chk CHECK (sort_dir IN ('asc', 'desc'))
      )
    `;
    await sql`
      CREATE UNIQUE INDEX IF NOT EXISTS mike_table_views_owner_view_name_idx
      ON public.mike_table_views (tenant_id, user_id, view_id, lower(name))
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS mike_table_views_owner_view_updated_idx
      ON public.mike_table_views (tenant_id, user_id, view_id, updated_at DESC)
    `;
  } catch (e: any) {
    if (isPermissionError(e)) {
      throw new Error(savedViewsDbSetupError(e));
    }
    throw e;
  }
}

export async function listSavedViews(
  tenantId: string,
  userId: string,
  viewId: unknown
): Promise<SavedTableViewRow[]> {
  if (!isUuid(tenantId)) throw new Error("Select a tenant");
  const owner = requireOwnerId(userId);
  const tableId = requireViewId(viewId);
  await ensureSavedViewsSchema();
  const sql = getSql();
  try {
    const rows = await sql`
      SELECT id, tenant_id, user_id, view_id, name, hidden_keys, sort_key, sort_dir, page_size, q, created_at, updated_at
      FROM public.mike_table_views
      WHERE tenant_id = ${tenantId}::uuid
        AND user_id = ${owner}
        AND view_id = ${tableId}
      ORDER BY updated_at DESC
      LIMIT ${TABLE_VIEW_LIST_MAX}
    `;
    const out: SavedTableViewRow[] = [];
    for (let i = 0; i < rows.length; i++) out.push(rowToSaved(rows[i]));
    return out;
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(savedViewsDbSetupError(e));
    }
    throw e;
  }
}

/** Unfiltered owner list for GET /api/dashboard-builder/saved-views (same mike_table_views rows). */
export async function listSavedViewsForOwner(
  tenantId: string,
  userId: string,
  viewId?: unknown
): Promise<SavedTableViewRow[]> {
  if (viewId != null && String(viewId).trim()) {
    return listSavedViews(tenantId, userId, viewId);
  }
  if (!isUuid(tenantId)) throw new Error("Select a tenant");
  const owner = requireOwnerId(userId);
  await ensureSavedViewsSchema();
  const sql = getSql();
  try {
    const rows = await sql`
      SELECT id, tenant_id, user_id, view_id, name, hidden_keys, sort_key, sort_dir, page_size, q, created_at, updated_at
      FROM public.mike_table_views
      WHERE tenant_id = ${tenantId}::uuid
        AND user_id = ${owner}
      ORDER BY updated_at DESC
      LIMIT 200
    `;
    const out: SavedTableViewRow[] = [];
    for (let i = 0; i < rows.length; i++) out.push(rowToSaved(rows[i]));
    return out;
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(savedViewsDbSetupError(e));
    }
    throw e;
  }
}

export async function getSavedView(tenantId: string, userId: string, id: string): Promise<SavedTableViewRow | null> {
  if (!isUuid(tenantId) || !isUuid(id)) return null;
  const owner = requireOwnerId(userId);
  await ensureSavedViewsSchema();
  const sql = getSql();
  try {
    const rows = await sql`
      SELECT id, tenant_id, user_id, view_id, name, hidden_keys, sort_key, sort_dir, page_size, q, created_at, updated_at
      FROM public.mike_table_views
      WHERE id = ${id}::uuid
        AND tenant_id = ${tenantId}::uuid
        AND user_id = ${owner}
      LIMIT 1
    `;
    return rows && rows[0] ? rowToSaved(rows[0]) : null;
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(savedViewsDbSetupError(e));
    }
    throw e;
  }
}

export async function upsertSavedView(opts: {
  tenantId: string;
  userId: string;
  viewId: unknown;
  view: unknown;
}): Promise<SavedTableViewRow> {
  if (!isUuid(opts.tenantId)) throw new Error("Select a tenant");
  const owner = requireOwnerId(opts.userId);
  const tableId = requireViewId(opts.viewId);
  const payload = normalizeSavedView(opts.view);
  if (!payload) throw new Error("View name is required");
  await ensureSavedViewsSchema();
  const existing = await listSavedViews(opts.tenantId, owner, tableId);
  let match: SavedTableViewRow | null = null;
  for (let i = 0; i < existing.length; i++) {
    if (existing[i].name.toLowerCase() === payload.name.toLowerCase()) {
      match = existing[i];
      break;
    }
  }
  if (!match && existing.length >= TABLE_VIEW_LIST_MAX) {
    throw new Error("Saved views are full (" + TABLE_VIEW_LIST_MAX + "). Delete one before saving another.");
  }
  const hiddenJson = JSON.stringify(payload.hiddenKeys);
  const sql = getSql();
  try {
    if (match) {
      const rows = await sql`
        UPDATE public.mike_table_views
        SET name = ${payload.name},
            hidden_keys = ${hiddenJson}::jsonb,
            sort_key = ${payload.sortKey},
            sort_dir = ${payload.sortDir},
            page_size = ${payload.pageSize},
            q = ${payload.q},
            updated_at = now()
        WHERE id = ${match.id}::uuid
          AND tenant_id = ${opts.tenantId}::uuid
          AND user_id = ${owner}
        RETURNING id, tenant_id, user_id, view_id, name, hidden_keys, sort_key, sort_dir, page_size, q, created_at, updated_at
      `;
      return rowToSaved(rows[0]);
    }
    const id = newId();
    const rows = await sql`
      INSERT INTO public.mike_table_views (
        id, tenant_id, user_id, view_id, name, hidden_keys, sort_key, sort_dir, page_size, q, created_at, updated_at
      ) VALUES (
        ${id}::uuid,
        ${opts.tenantId}::uuid,
        ${owner},
        ${tableId},
        ${payload.name},
        ${hiddenJson}::jsonb,
        ${payload.sortKey},
        ${payload.sortDir},
        ${payload.pageSize},
        ${payload.q},
        now(),
        now()
      )
      RETURNING id, tenant_id, user_id, view_id, name, hidden_keys, sort_key, sort_dir, page_size, q, created_at, updated_at
    `;
    return rowToSaved(rows[0]);
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(savedViewsDbSetupError(e));
    }
    throw e;
  }
}

export async function updateSavedView(opts: {
  tenantId: string;
  userId: string;
  id: string;
  name?: unknown;
  hiddenKeys?: unknown;
  sortKey?: unknown;
  sortDir?: unknown;
  pageSize?: unknown;
  q?: unknown;
}): Promise<SavedTableViewRow | null> {
  const existing = await getSavedView(opts.tenantId, opts.userId, opts.id);
  if (!existing) return null;
  const owner = requireOwnerId(opts.userId);
  const name = opts.name != null ? requireViewName(opts.name) : existing.name;
  const hiddenKeys = opts.hiddenKeys != null ? normalizeHiddenKeys(opts.hiddenKeys) : existing.hiddenKeys;
  const sortKey =
    opts.sortKey !== undefined
      ? opts.sortKey
        ? String(opts.sortKey).trim().slice(0, 60) || null
        : null
      : existing.sortKey;
  const sortDir = opts.sortDir != null ? normalizeSortDir(opts.sortDir) : existing.sortDir;
  const pageSize = opts.pageSize != null ? normalizePageSize(opts.pageSize, existing.pageSize) : existing.pageSize;
  const q = opts.q != null ? String(opts.q || "").slice(0, 80) : existing.q;
  const hiddenJson = JSON.stringify(hiddenKeys);
  const sql = getSql();
  try {
    const rows = await sql`
      UPDATE public.mike_table_views
      SET name = ${name},
          hidden_keys = ${hiddenJson}::jsonb,
          sort_key = ${sortKey},
          sort_dir = ${sortDir},
          page_size = ${pageSize},
          q = ${q},
          updated_at = now()
      WHERE id = ${opts.id}::uuid
        AND tenant_id = ${opts.tenantId}::uuid
        AND user_id = ${owner}
      RETURNING id, tenant_id, user_id, view_id, name, hidden_keys, sort_key, sort_dir, page_size, q, created_at, updated_at
    `;
    return rows && rows[0] ? rowToSaved(rows[0]) : null;
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(savedViewsDbSetupError(e));
    }
    throw e;
  }
}

export async function deleteSavedView(tenantId: string, userId: string, id: string): Promise<boolean> {
  if (!isUuid(tenantId) || !isUuid(id)) return false;
  const owner = requireOwnerId(userId);
  await ensureSavedViewsSchema();
  const sql = getSql();
  try {
    const rows = await sql`
      DELETE FROM public.mike_table_views
      WHERE id = ${id}::uuid
        AND tenant_id = ${tenantId}::uuid
        AND user_id = ${owner}
      RETURNING id
    `;
    return !!(rows && rows[0]);
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(savedViewsDbSetupError(e));
    }
    throw e;
  }
}

export async function importSavedViews(opts: {
  tenantId: string;
  userId: string;
  viewId: unknown;
  views: unknown;
}): Promise<SavedTableViewRow[]> {
  const tableId = requireViewId(opts.viewId);
  const incoming = normalizeSavedViews(opts.views);
  const existing = await listSavedViews(opts.tenantId, opts.userId, tableId);
  const have: Record<string, boolean> = {};
  for (let i = 0; i < existing.length; i++) have[existing[i].name.toLowerCase()] = true;
  for (let i = 0; i < incoming.length; i++) {
    if (have[incoming[i].name.toLowerCase()]) continue;
    if (existing.length >= TABLE_VIEW_LIST_MAX) break;
    const saved = await upsertSavedView({
      tenantId: opts.tenantId,
      userId: opts.userId,
      viewId: tableId,
      view: incoming[i],
    });
    existing.unshift(saved);
    have[saved.name.toLowerCase()] = true;
  }
  return listSavedViews(opts.tenantId, opts.userId, tableId);
}

export function payloadFromRow(row: SavedTableViewRow): SavedTableViewPayload {
  return {
    name: row.name,
    hiddenKeys: row.hiddenKeys,
    sortKey: row.sortKey,
    sortDir: row.sortDir,
    pageSize: row.pageSize,
    q: row.q,
  };
}
