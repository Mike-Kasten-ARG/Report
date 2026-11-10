import {
  normalizePageSize as normalizeSavedPageSize,
  normalizeSavedView,
  normalizeSavedViews,
  tableViewsStorageKey,
} from "./savedViews/normalize";
import { TABLE_VIEWS_STORAGE_PREFIX } from "./savedViews/types";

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
  return normalizeSavedPageSize(value, fallback);
}

export function storageKey(viewId: string): string {
  return tableViewsStorageKey(viewId);
}

export function readSavedViews(viewId: string): SavedTableView[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(storageKey(viewId));
    if (!raw) return [];
    return normalizeSavedViews(JSON.parse(raw));
  } catch {
    return [];
  }
}

export { normalizeSavedView, normalizeSavedViews, TABLE_VIEWS_STORAGE_PREFIX };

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

const SKIP_TOTAL_KEY = /rank|pct|percent|week|age|day|rate|ratio|cover|gmroi|share|avg|average/i;
const SKIP_TOTAL_LABEL = /rank|%|week|age|day|rate|ratio|cover|gmroi|share|\bavg|\baverage\b/i;

/** Inventory turns, but not Return $ / returns columns. */
function skipTurnsToken(key: string, label: string): boolean {
  const keyNoReturn = String(key || "").replace(/returns?/gi, "");
  const labelNoReturn = String(label || "").replace(/returns?/gi, "");
  if (/turns/i.test(keyNoReturn)) return true;
  if (/\bturns\b/i.test(labelNoReturn)) return true;
  return false;
}

function skipDioToken(key: string, label: string): boolean {
  const k = String(key || "");
  if (/^dio$/i.test(k)) return true;
  if (/Dio$/.test(k) || /_dio$/i.test(k)) return true;
  if (/\bdio\b/i.test(String(label || ""))) return true;
  return false;
}

/** Codes / ids that look numeric but must never footer-sum. */
export const IDENTIFIER_COLUMN_KEYS = [
  "branch",
  "whse",
  "warehouse",
  "location",
  "loc",
  "company",
  "vendornum",
  "vendnum",
  "vendorno",
  "vendorcode",
  "custnum",
  "customernum",
  "custno",
  "customerno",
  "customercode",
  "ponum",
  "po",
  "ordernum",
  "ordnum",
  "orderno",
  "invoicenum",
  "invnum",
  "invoiceno",
  "invno",
  "salesman",
  "slsman",
  "slmn",
  "buyer",
  "linenum",
  "lineno",
  "line",
  "linenumber",
  "year",
  "period",
  "zip",
  "zipcode",
  "postal",
  "phone",
  "tel",
  "telephone",
  "rcvngnum",
  "apinvoice",
] as const;

const IDENTIFIER_KEY_SET = new Set<string>(IDENTIFIER_COLUMN_KEYS);
const ENTITY_ID_KEY =
  /^(vendor|vend|cust|customer|po|order|ord|invoice|inv|salesman|slsman|buyer|line|whse|warehouse|branch|company|loc|location).*(num|no|code|id)$/;
const IDENTIFIER_LABEL =
  /^(branch|whse|warehouse|location|company|vendor\s*(#|num|number|code)?|customer\s*(#|num|number|code)?|cust\s*(#|num)?|po(\s*#)?|order\s*(#|num|number)?|invoice\s*(#|num|number)?|salesman|buyer|line\s*(#|num|number)?|year|period|zip|phone|rcvng#|ap invoice)$/i;

function normalizeColumnKey(key: string) {
  return String(key || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

export function isIdentifierColumn(key: string, label = ""): boolean {
  const k = normalizeColumnKey(key);
  if (IDENTIFIER_KEY_SET.has(k)) return true;
  if (ENTITY_ID_KEY.test(k)) return true;
  if (label && IDENTIFIER_LABEL.test(String(label).trim())) return true;
  return false;
}

export type FooterColumn = {
  key: string;
  label: string;
  total?: boolean;
  footer?: (rows: Record<string, unknown>[]) => unknown;
};

export function looksTotalable(key: string, label: string, rows: Record<string, unknown>[]): boolean {
  if (isIdentifierColumn(key, label)) return false;
  if (SKIP_TOTAL_KEY.test(key) || SKIP_TOTAL_LABEL.test(label)) return false;
  if (skipTurnsToken(key, label) || skipDioToken(key, label)) return false;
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

/** Footer label: totals cover the filtered set, which may be larger than the page. */
export function tableFooterTotalLabel(filteredCount: number, shownCount: number) {
  const filtered = Number(filteredCount) || 0;
  const shown = Number(shownCount) || 0;
  const filteredText = filtered.toLocaleString("en-US");
  if (shown > 0 && shown < filtered) {
    return "Total · " + filteredText + " filtered · " + shown.toLocaleString("en-US") + " shown";
  }
  return "Total · " + filteredText + " filtered";
}

/** Span the scope label across leading empty footer cells so it can wrap instead of truncating. */
export function tableFooterLabelSpan(cols: FooterColumn[], rows: Record<string, unknown>[]): number {
  if (!cols.length) return 1;
  if (resolveFooterValue(cols[0], rows) != null) return 1;
  let span = 1;
  for (let i = 1; i < cols.length; i++) {
    if (resolveFooterValue(cols[i], rows) != null) break;
    span += 1;
  }
  return span;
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

/** Total(numerator) / total(denominator). Blank when the denominator is 0. */
export function weightedRatio(
  rows: Record<string, unknown>[],
  numeratorKey: string,
  denominatorKey: string
): number | null {
  const num = sumColumn(rows, numeratorKey);
  const den = sumColumn(rows, denominatorKey);
  if (num == null || den == null || den === 0) return null;
  return num / den;
}

export function resolveFooterValue(col: FooterColumn, rows: Record<string, unknown>[]): number | null {
  if (typeof col.footer === "function") {
    const raw = col.footer(rows);
    if (raw == null || raw === "") return null;
    const n = typeof raw === "number" ? raw : Number(raw);
    return Number.isFinite(n) ? n : null;
  }
  if (col.total === true) return sumColumn(rows, col.key);
  if (col.total === false) return null;
  if (!looksTotalable(col.key, col.label, rows)) return null;
  return sumColumn(rows, col.key);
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
