import { isUuid } from "../dashboards/ids";
import type { BuilderOpenMap, BuilderOpenRow } from "../builderOpens/types";
import { DASHBOARD_OPENED_STORAGE_KEY } from "../builderOpens/types";
import { parseOpenedMap } from "../builderOpens/normalize";
import type { SavedTableViewPayload, SavedTableViewRow } from "../savedViews/types";
import { TABLE_VIEWS_STORAGE_PREFIX } from "../savedViews/types";
import { normalizeSavedView, normalizeViewId } from "../savedViews/normalize";

/**
 * Published Coder 2 contract names. Existing equivalents (do not CREATE a second system):
 *   dashboard_last_opened  → public.mike_builder_opens (item_kind = 'dashboard')
 *   dashboard_saved_views  → public.mike_table_views
 */
export const CONTRACT_LAST_OPENED_TABLE = "dashboard_last_opened";
export const CONTRACT_SAVED_VIEWS_TABLE = "dashboard_saved_views";

export const DASHBOARD_BUILDER_LAST_OPENED_PATH = "/api/dashboard-builder/last-opened";
export const DASHBOARD_BUILDER_SAVED_VIEWS_PATH = "/api/dashboard-builder/saved-views";
export const DASHBOARD_BUILDER_HOME_SCREEN_PATH = "/api/dashboard-builder/home-screen";

/** Keys found in-repo. Read-once then prefer server. */
export const FOUND_OPENED_STORAGE_KEYS = [DASHBOARD_OPENED_STORAGE_KEY] as const;
export const FOUND_SAVED_VIEW_STORAGE_PREFIX = TABLE_VIEWS_STORAGE_PREFIX;

/**
 * Spec keys searched and not present in the repo. Read-once if a device still has them;
 * never invent them as a write source of truth.
 */
export const LEGACY_DASHBOARD_OPENED_KEYS = [
  "askmike.dashboard.lastOpened",
  "askmike.dashboard.last-opened",
  "askmike.dashboard.opened",
  "dashboardBuilder.lastOpened",
] as const;

export const LEGACY_DASHBOARD_SAVED_VIEW_KEYS = [
  "askmike.dashboard.savedViews",
  "dashboardBuilder.savedViews",
] as const;

export type DashboardLastOpenedRow = {
  kind: "dashboard";
  dashboardId: string;
  itemId: string;
  lastOpenedAt: string;
  openedAt: string;
};

export type DashboardSavedViewContract = {
  id: string;
  dashboardId: string | null;
  name: string;
  config: Record<string, unknown>;
  updatedAt: string;
};

export function lastOpenedMapFromRows(rows: BuilderOpenRow[]): BuilderOpenMap {
  const map: BuilderOpenMap = {};
  for (let i = 0; i < rows.length; i++) map[rows[i].itemId] = rows[i].openedAt;
  return map;
}

export function lastOpenedListFromRows(rows: BuilderOpenRow[]): DashboardLastOpenedRow[] {
  const out: DashboardLastOpenedRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    out.push({
      kind: "dashboard",
      dashboardId: rows[i].itemId,
      itemId: rows[i].itemId,
      lastOpenedAt: rows[i].openedAt,
      openedAt: rows[i].openedAt,
    });
  }
  return out;
}

export function lastOpenedResponse(rows: BuilderOpenRow[]) {
  return {
    lastOpened: lastOpenedMapFromRows(rows),
    opens: lastOpenedListFromRows(rows),
  };
}

export function requireDashboardId(body: unknown): string {
  const rec = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const id = String(rec.dashboardId || rec.itemId || rec.id || "").trim();
  if (!isUuid(id)) throw new Error("dashboardId must be a dashboard id");
  return id;
}

export function optionalOpenedAt(body: unknown): string | undefined {
  const rec = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const raw = rec.lastOpenedAt != null ? rec.lastOpenedAt : rec.openedAt;
  if (raw == null || raw === "") return undefined;
  return String(raw);
}

export function savedViewToContract(row: SavedTableViewRow): DashboardSavedViewContract {
  return {
    id: row.id,
    dashboardId: isUuid(row.viewId) ? row.viewId : null,
    name: row.name,
    config: {
      viewId: row.viewId,
      hiddenKeys: row.hiddenKeys,
      sortKey: row.sortKey,
      sortDir: row.sortDir,
      pageSize: row.pageSize,
      q: row.q,
    },
    updatedAt: row.updatedAt,
  };
}

export function parseSavedViewWrite(body: unknown): { viewId: string; view: SavedTableViewPayload } {
  const rec = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const config = rec.config && typeof rec.config === "object" && !Array.isArray(rec.config) ? (rec.config as Record<string, unknown>) : {};
  const viewId = normalizeViewId(rec.dashboardId || rec.viewId || config.dashboardId || config.viewId || "dashboard-builder");
  const merged = Object.assign({}, config);
  const recKeys = Object.keys(rec);
  for (let i = 0; i < recKeys.length; i++) {
    if (recKeys[i] === "config") continue;
    if (rec[recKeys[i]] != null) merged[recKeys[i]] = rec[recKeys[i]];
  }
  const view = normalizeSavedView(merged);
  if (!view) throw new Error("View name is required");
  return { viewId: viewId, view: view };
}

export function parseOpenedLegacyMaps(rawByKey: Record<string, unknown>): BuilderOpenMap {
  const out: BuilderOpenMap = {};
  const keys = Object.keys(rawByKey);
  for (let i = 0; i < keys.length; i++) {
    const parsed = parseOpenedMap(rawByKey[keys[i]]);
    const ids = Object.keys(parsed);
    for (let j = 0; j < ids.length; j++) {
      const prev = out[ids[j]];
      if (!prev || prev < parsed[ids[j]]) out[ids[j]] = parsed[ids[j]];
    }
  }
  return out;
}
