export const TABLE_PAGE_SIZES = [10, 20, 50, 100] as const;

export type TableSortDir = "asc" | "desc";

export type SavedTableView = {
  name: string;
  hiddenKeys: string[];
  sortKey: string | null;
  sortDir: TableSortDir;
  pageSize: number;
  q: string;
};

export type TableViewState = {
  hiddenKeys: string[];
  sortKey: string | null;
  sortDir: TableSortDir;
  pageSize: number;
  q: string;
};

const STORAGE_PREFIX = "mcubed.table-views.v1.";

export function defaultTableView(pageSize: number): TableViewState {
  return {
    hiddenKeys: [],
    sortKey: null,
    sortDir: "asc",
    pageSize: normalizePageSize(pageSize),
    q: "",
  };
}

export function normalizePageSize(value: unknown, fallback = 20): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  const rounded = Math.round(n);
  if (rounded < 5) return 5;
  if (rounded > 200) return 200;
  return rounded;
}

export function storageKey(viewId: string): string {
  return STORAGE_PREFIX + String(viewId || "default").slice(0, 120);
}

export function readSavedViews(viewId: string): SavedTableView[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(storageKey(viewId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: SavedTableView[] = [];
    for (let i = 0; i < parsed.length; i++) {
      const row = parsed[i];
      if (!row || typeof row !== "object") continue;
      const name = String(row.name || "").trim().slice(0, 40);
      if (!name) continue;
      out.push({
        name: name,
        hiddenKeys: Array.isArray(row.hiddenKeys) ? row.hiddenKeys.map(String).slice(0, 40) : [],
        sortKey: row.sortKey ? String(row.sortKey).slice(0, 60) : null,
        sortDir: row.sortDir === "desc" ? "desc" : "asc",
        pageSize: normalizePageSize(row.pageSize),
        q: String(row.q || "").slice(0, 80),
      });
    }
    return out.slice(0, 12);
  } catch {
    return [];
  }
}

export function writeSavedViews(viewId: string, views: SavedTableView[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey(viewId), JSON.stringify(views.slice(0, 12)));
  } catch {
    /* ignore quota */
  }
}

export function upsertSavedView(viewId: string, view: SavedTableView): SavedTableView[] {
  const current = readSavedViews(viewId);
  const name = view.name.trim().slice(0, 40);
  if (!name) return current;
  const next = current.filter(function (row) {
    return row.name.toLowerCase() !== name.toLowerCase();
  });
  next.unshift(Object.assign({}, view, { name: name }));
  const sliced = next.slice(0, 12);
  writeSavedViews(viewId, sliced);
  return sliced;
}

export function deleteSavedView(viewId: string, name: string): SavedTableView[] {
  const next = readSavedViews(viewId).filter(function (row) {
    return row.name.toLowerCase() !== String(name || "").toLowerCase();
  });
  writeSavedViews(viewId, next);
  return next;
}

export function rowSearchText(row: Record<string, unknown>, keys: string[]): string {
  const parts: string[] = [];
  for (let i = 0; i < keys.length; i++) {
    const value = row[keys[i]];
    if (value == null || value === "") continue;
    parts.push(String(value));
  }
  return parts.join(" ").toLowerCase();
}

export function filterRows<T extends Record<string, unknown>>(rows: T[], q: string, keys: string[]): T[] {
  const needle = String(q || "").trim().toLowerCase();
  if (!needle) return rows;
  const out: T[] = [];
  for (let i = 0; i < rows.length; i++) {
    if (rowSearchText(rows[i], keys).indexOf(needle) >= 0) out.push(rows[i]);
  }
  return out;
}

export function sortRows<T extends Record<string, unknown>>(
  rows: T[],
  sortKey: string | null,
  sortDir: TableSortDir
): T[] {
  if (!sortKey) return rows;
  const copy = rows.slice();
  const dir = sortDir === "desc" ? -1 : 1;
  copy.sort(function (a, b) {
    const va = a[sortKey];
    const vb = b[sortKey];
    if (va == null && vb == null) return 0;
    if (va == null) return 1;
    if (vb == null) return -1;
    if (typeof va === "number" && typeof vb === "number") {
      if (va === vb) return 0;
      return va < vb ? -dir : dir;
    }
    const na = Number(va);
    const nb = Number(vb);
    if (Number.isFinite(na) && Number.isFinite(nb) && String(va).trim() !== "" && String(vb).trim() !== "") {
      if (na === nb) return 0;
      return na < nb ? -dir : dir;
    }
    return dir * String(va).localeCompare(String(vb), undefined, { numeric: true, sensitivity: "base" });
  });
  return copy;
}

const SKIP_TOTAL_KEY = /rank|pct|percent|week|age|day|rate|ratio|cover|gmroi|share/i;
const SKIP_TOTAL_LABEL = /rank|%|week|age|day|rate|ratio|cover|gmroi|share/i;

export function looksTotalable(key: string, label: string, rows: Record<string, unknown>[]): boolean {
  if (SKIP_TOTAL_KEY.test(key) || SKIP_TOTAL_LABEL.test(label)) return false;
  let seen = 0;
  let nums = 0;
  const limit = Math.min(rows.length, 40);
  for (let i = 0; i < limit; i++) {
    const value = rows[i][key];
    if (value == null || value === "") continue;
    seen += 1;
    if (typeof value === "number" && Number.isFinite(value)) nums += 1;
    else if (typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value.trim())) nums += 1;
  }
  return seen > 0 && nums / seen >= 0.8;
}

export function sumColumn(rows: Record<string, unknown>[], key: string): number | null {
  let sum = 0;
  let any = false;
  for (let i = 0; i < rows.length; i++) {
    const n = Number(rows[i][key]);
    if (!Number.isFinite(n)) continue;
    sum += n;
    any = true;
  }
  return any ? sum : null;
}

export function csvEscapeCell(value: string): string {
  if (/[",\n\r]/.test(value)) return '"' + value.replace(/"/g, '""') + '"';
  return value;
}

export function rowsToCsv(
  rows: Record<string, unknown>[],
  columns: { key: string; label: string; format?: (value: unknown, row: Record<string, unknown>) => string }[]
): string {
  const lines: string[] = [];
  lines.push(columns.map(function (col) { return csvEscapeCell(col.label); }).join(","));
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    lines.push(
      columns
        .map(function (col) {
          const raw = row[col.key];
          const text = col.format ? col.format(raw, row) : raw == null ? "" : String(raw);
          return csvEscapeCell(text);
        })
        .join(",")
    );
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

export function downloadTextFile(filename: string, text: string, mime = "text/csv;charset=utf-8") {
  if (typeof window === "undefined") return;
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function pageSizeOptions(preferred: number): number[] {
  const set: number[] = [];
  const add = function (n: number) {
    if (set.indexOf(n) < 0) set.push(n);
  };
  add(normalizePageSize(preferred));
  for (let i = 0; i < TABLE_PAGE_SIZES.length; i++) add(TABLE_PAGE_SIZES[i]);
  set.sort(function (a, b) {
    return a - b;
  });
  return set;
}
