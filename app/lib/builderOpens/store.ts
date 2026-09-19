import { getSql } from "../db";
import { isUuid } from "../dashboards/ids";
import { normalizeOpenKind, normalizeOpenedAt, requireItemId, requireOpenKind } from "./normalize";
import { BUILDER_OPEN_IMPORT_MAX, type BuilderOpenKind, type BuilderOpenMap, type BuilderOpenRow } from "./types";

function isPermissionError(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("permission denied") >= 0;
}

function isMissingRelation(e: any) {
  const msg = String((e && e.message) || e || "").toLowerCase();
  return msg.indexOf("does not exist") >= 0 || msg.indexOf("undefined table") >= 0;
}

export function builderOpensDbSetupError(e: any) {
  const msg = e && e.message ? String(e.message) : "database write failed";
  if (msg.indexOf("TODO(backend)") === 0) return msg;
  return (
    "TODO(backend): create public.mike_builder_opens as the database owner (see app/lib/builderOpens/schema.sql), then GRANT SELECT/INSERT/UPDATE/DELETE to the app role. " +
    msg
  );
}

function requireOwnerId(value: unknown): string {
  const id = String(value || "").trim();
  if (!id) throw new Error("Sign in is required to persist last opened");
  return id.slice(0, 80);
}

function relPresent(value: unknown) {
  return value === true || value === "t" || value === "true";
}

function iso(value: unknown): string {
  return normalizeOpenedAt(value);
}

export async function ensureBuilderOpensSchema() {
  const sql = getSql();
  let hasOpens = false;
  try {
    const rows = await sql`
      SELECT (
        to_regclass('public.mike_builder_opens') IS NOT NULL
        OR EXISTS (
          SELECT 1 FROM information_schema.tables
          WHERE table_schema = 'public' AND table_name = 'mike_builder_opens'
        )
      ) AS present
    `;
    hasOpens = relPresent(rows && rows[0] && (rows[0] as { present?: unknown }).present);
  } catch (probeErr: any) {
    if (isPermissionError(probeErr) && !isMissingRelation(probeErr)) {
      throw new Error(builderOpensDbSetupError(probeErr));
    }
    throw probeErr;
  }
  if (hasOpens) return;

  try {
    await sql`
      CREATE TABLE IF NOT EXISTS public.mike_builder_opens (
        tenant_id uuid NOT NULL REFERENCES public.tenants(id),
        user_id text NOT NULL,
        item_kind text NOT NULL,
        item_id uuid NOT NULL,
        opened_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (tenant_id, user_id, item_kind, item_id),
        CONSTRAINT mike_builder_opens_kind_chk CHECK (item_kind IN ('dashboard', 'report'))
      )
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS mike_builder_opens_owner_recent_idx
      ON public.mike_builder_opens (tenant_id, user_id, item_kind, opened_at DESC)
    `;
  } catch (e: any) {
    if (isPermissionError(e)) {
      throw new Error(builderOpensDbSetupError(e));
    }
    throw e;
  }
}

export async function listOpenedAt(
  tenantId: string,
  userId: string,
  kind?: BuilderOpenKind
): Promise<BuilderOpenRow[]> {
  if (!isUuid(tenantId)) throw new Error("Select a tenant");
  const owner = requireOwnerId(userId);
  await ensureBuilderOpensSchema();
  const sql = getSql();
  try {
    const rows = kind
      ? await sql`
          SELECT item_kind, item_id, opened_at
          FROM public.mike_builder_opens
          WHERE tenant_id = ${tenantId}::uuid
            AND user_id = ${owner}
            AND item_kind = ${kind}
          ORDER BY opened_at DESC
        `
      : await sql`
          SELECT item_kind, item_id, opened_at
          FROM public.mike_builder_opens
          WHERE tenant_id = ${tenantId}::uuid
            AND user_id = ${owner}
          ORDER BY opened_at DESC
        `;
    const out: BuilderOpenRow[] = [];
    for (let i = 0; i < rows.length; i++) {
      const rowKind = normalizeOpenKind(rows[i] && rows[i].item_kind);
      const itemId = String((rows[i] && rows[i].item_id) || "").trim();
      if (!rowKind || !isUuid(itemId)) continue;
      out.push({ kind: rowKind, itemId: itemId, openedAt: iso(rows[i] && rows[i].opened_at) });
    }
    return out;
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(builderOpensDbSetupError(e));
    }
    throw e;
  }
}

export async function openedAtMap(
  tenantId: string,
  userId: string,
  kind: BuilderOpenKind
): Promise<BuilderOpenMap> {
  const rows = await listOpenedAt(tenantId, userId, kind);
  const map: BuilderOpenMap = {};
  for (let i = 0; i < rows.length; i++) map[rows[i].itemId] = rows[i].openedAt;
  return map;
}

/** List endpoints stay up even when the opens table is not created yet. */
export async function openedAtMapSafe(
  tenantId: string,
  userId: string,
  kind: BuilderOpenKind
): Promise<BuilderOpenMap> {
  try {
    return await openedAtMap(tenantId, userId, kind);
  } catch {
    return {};
  }
}

export async function markOpened(opts: {
  tenantId: string;
  userId: string;
  kind: unknown;
  itemId: unknown;
  openedAt?: unknown;
}): Promise<BuilderOpenRow> {
  if (!isUuid(opts.tenantId)) throw new Error("Select a tenant");
  const owner = requireOwnerId(opts.userId);
  const kind = requireOpenKind(opts.kind);
  const itemId = requireItemId(opts.itemId);
  const openedAt = opts.openedAt != null ? normalizeOpenedAt(opts.openedAt) : new Date().toISOString();
  await ensureBuilderOpensSchema();
  const sql = getSql();
  try {
    const rows =
      opts.openedAt != null
        ? await sql`
            INSERT INTO public.mike_builder_opens (tenant_id, user_id, item_kind, item_id, opened_at)
            VALUES (
              ${opts.tenantId}::uuid,
              ${owner},
              ${kind},
              ${itemId}::uuid,
              ${openedAt}::timestamptz
            )
            ON CONFLICT (tenant_id, user_id, item_kind, item_id)
            DO UPDATE SET opened_at = GREATEST(public.mike_builder_opens.opened_at, EXCLUDED.opened_at)
            RETURNING item_kind, item_id, opened_at
          `
        : await sql`
            INSERT INTO public.mike_builder_opens (tenant_id, user_id, item_kind, item_id, opened_at)
            VALUES (
              ${opts.tenantId}::uuid,
              ${owner},
              ${kind},
              ${itemId}::uuid,
              now()
            )
            ON CONFLICT (tenant_id, user_id, item_kind, item_id)
            DO UPDATE SET opened_at = now()
            RETURNING item_kind, item_id, opened_at
          `;
    const row = rows && rows[0];
    return {
      kind: kind,
      itemId: itemId,
      openedAt: row ? iso(row.opened_at) : openedAt,
    };
  } catch (e: any) {
    if (isMissingRelation(e) || isPermissionError(e)) {
      throw new Error(builderOpensDbSetupError(e));
    }
    throw e;
  }
}

/** GET /api/dashboards/:id and /api/reports/:id record an open without failing the read. */
export async function markOpenedSafe(opts: {
  tenantId: string;
  userId: string;
  kind: BuilderOpenKind;
  itemId: string;
}): Promise<string | null> {
  try {
    const row = await markOpened(opts);
    return row.openedAt;
  } catch {
    return null;
  }
}

export async function importOpened(opts: {
  tenantId: string;
  userId: string;
  items: BuilderOpenRow[];
}): Promise<BuilderOpenRow[]> {
  const sliced = (opts.items || []).slice(0, BUILDER_OPEN_IMPORT_MAX);
  const out: BuilderOpenRow[] = [];
  for (let i = 0; i < sliced.length; i++) {
    const row = await markOpened({
      tenantId: opts.tenantId,
      userId: opts.userId,
      kind: sliced[i].kind,
      itemId: sliced[i].itemId,
      openedAt: sliced[i].openedAt,
    });
    out.push(row);
  }
  return out;
}

export function attachLastOpenedAt<T extends { id: string }>(
  items: T[],
  map: BuilderOpenMap
): Array<T & { lastOpenedAt: string | null }> {
  const out: Array<T & { lastOpenedAt: string | null }> = [];
  for (let i = 0; i < items.length; i++) {
    const id = String(items[i].id || "");
    out.push(Object.assign({}, items[i], { lastOpenedAt: map[id] || null }));
  }
  return out;
}
