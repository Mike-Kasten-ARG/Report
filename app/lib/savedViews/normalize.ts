import {
  TABLE_VIEW_HIDDEN_MAX,
  TABLE_VIEW_ID_MAX,
  TABLE_VIEW_LIST_MAX,
  TABLE_VIEW_NAME_MAX,
  TABLE_VIEW_Q_MAX,
  TABLE_VIEW_SORT_KEY_MAX,
  TABLE_VIEWS_STORAGE_PREFIX,
  type SavedTableViewPayload,
  type TableSortDir,
} from "./types";

export function normalizePageSize(value: unknown, fallback = 20): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  const rounded = Math.round(n);
  if (rounded < 5) return 5;
  if (rounded > 200) return 200;
  return rounded;
}

export function normalizeViewId(value: unknown): string {
  return String(value || "default").trim().slice(0, TABLE_VIEW_ID_MAX) || "default";
}

export function requireViewId(value: unknown): string {
  const id = normalizeViewId(value);
  if (!id) throw new Error("viewId is required");
  return id;
}

export function normalizeViewName(value: unknown): string {
  return String(value || "").trim().slice(0, TABLE_VIEW_NAME_MAX);
}

export function requireViewName(value: unknown): string {
  const name = normalizeViewName(value);
  if (!name) throw new Error("View name is required");
  return name;
}

export function normalizeSortDir(value: unknown): TableSortDir {
  return value === "desc" ? "desc" : "asc";
}

export function normalizeHiddenKeys(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < value.length && out.length < TABLE_VIEW_HIDDEN_MAX; i++) {
    const key = String(value[i] || "").trim().slice(0, TABLE_VIEW_SORT_KEY_MAX);
    if (!key || seen[key]) continue;
    seen[key] = true;
    out.push(key);
  }
  return out;
}

export function normalizeSavedView(raw: unknown, fallbackPageSize = 20): SavedTableViewPayload | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as {
    name?: unknown;
    hiddenKeys?: unknown;
    hidden_keys?: unknown;
    sortKey?: unknown;
    sort_key?: unknown;
    sortDir?: unknown;
    sort_dir?: unknown;
    pageSize?: unknown;
    page_size?: unknown;
    q?: unknown;
  };
  const name = normalizeViewName(row.name);
  if (!name) return null;
  const sortKeyRaw = row.sortKey != null ? row.sortKey : row.sort_key;
  return {
    name: name,
    hiddenKeys: normalizeHiddenKeys(row.hiddenKeys != null ? row.hiddenKeys : row.hidden_keys),
    sortKey: sortKeyRaw ? String(sortKeyRaw).trim().slice(0, TABLE_VIEW_SORT_KEY_MAX) || null : null,
    sortDir: normalizeSortDir(row.sortDir != null ? row.sortDir : row.sort_dir),
    pageSize: normalizePageSize(row.pageSize != null ? row.pageSize : row.page_size, fallbackPageSize),
    q: String(row.q || "").slice(0, TABLE_VIEW_Q_MAX),
  };
}

export function normalizeSavedViews(raw: unknown, fallbackPageSize = 20): SavedTableViewPayload[] {
  if (!Array.isArray(raw)) return [];
  const out: SavedTableViewPayload[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < raw.length; i++) {
    const view = normalizeSavedView(raw[i], fallbackPageSize);
    if (!view) continue;
    const key = view.name.toLowerCase();
    if (seen[key]) continue;
    seen[key] = true;
    out.push(view);
    if (out.length >= TABLE_VIEW_LIST_MAX) break;
  }
  return out;
}

export function tableViewsStorageKey(viewId: string): string {
  return TABLE_VIEWS_STORAGE_PREFIX + normalizeViewId(viewId);
}
