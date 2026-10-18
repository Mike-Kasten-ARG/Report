export const CUSTOMER_SEARCH_LIMIT = 80;
export const CUSTOMER_TOP_LIMIT = 12;
export const CUSTOMER_RECENT_LIMIT = 8;
export const CUSTOMER_360_ROW_HEIGHT = 44;
export const CUSTOMER_360_RECENT_KEY = "mcubed.customer360.recent";
export const CUSTOMER_360_FAVORITES_KEY = "mcubed.customer360.favorites";

export type CustomerPickerRow = {
  cust: string;
  name: string;
};

export function clampCustomerSearchLimit(value: unknown): number {
  if (value == null || value === "") return 40;
  const n = Number(value);
  if (!Number.isFinite(n)) return 40;
  return Math.max(1, Math.min(Math.floor(n), CUSTOMER_SEARCH_LIMIT));
}

export function customerSearchNeedle(query: string): string {
  return String(query || "").trim();
}

export function escapeLikePattern(value: string): string {
  return String(value || "").replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}

/** One result row: customer # plus name. */
export function customer360RowLabel(cust: string, name: string): string {
  const id = String(cust || "").trim();
  const label = String(name || "").trim();
  if (!id) return label;
  if (!label || label === id) return "#" + id;
  return "#" + id + "  " + label;
}

export function customerPickerKey(base: string, tenantId: string): string {
  const tenant = String(tenantId || "").trim();
  return tenant ? base + "." + tenant : base;
}

function normalizeRow(row: { cust?: string; name?: string } | null | undefined): CustomerPickerRow | null {
  const cust = String(row && row.cust != null ? row.cust : "").trim();
  if (!cust || cust.toLowerCase() === "unknown") return null;
  const name = String(row && row.name != null ? row.name : "").trim();
  return { cust: cust, name: name || cust };
}

export function readCustomerPickerList(key: string): CustomerPickerRow[] {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return [];
    const raw = storage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: CustomerPickerRow[] = [];
    const seen: Record<string, boolean> = {};
    for (let i = 0; i < parsed.length; i++) {
      const row = normalizeRow(parsed[i]);
      if (!row || seen[row.cust]) continue;
      seen[row.cust] = true;
      out.push(row);
    }
    return out;
  } catch {
    return [];
  }
}

export function writeCustomerPickerList(key: string, rows: CustomerPickerRow[]) {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return;
    storage.setItem(key, JSON.stringify(rows));
  } catch {
    /* ignore quota / private mode */
  }
}

export function rememberRecentCustomer(tenantId: string, row: CustomerPickerRow): CustomerPickerRow[] {
  const next = normalizeRow(row);
  const key = customerPickerKey(CUSTOMER_360_RECENT_KEY, tenantId);
  if (!next) return readCustomerPickerList(key);
  const prev = readCustomerPickerList(key).filter(function (item) {
    return item.cust !== next.cust;
  });
  const out = [next].concat(prev).slice(0, CUSTOMER_RECENT_LIMIT);
  writeCustomerPickerList(key, out);
  return out;
}

export function toggleFavoriteCustomer(tenantId: string, row: CustomerPickerRow): CustomerPickerRow[] {
  const next = normalizeRow(row);
  const key = customerPickerKey(CUSTOMER_360_FAVORITES_KEY, tenantId);
  const prev = readCustomerPickerList(key);
  if (!next) return prev;
  const exists = prev.some(function (item) {
    return item.cust === next.cust;
  });
  const out = exists
    ? prev.filter(function (item) {
        return item.cust !== next.cust;
      })
    : [next].concat(prev);
  writeCustomerPickerList(key, out);
  return out;
}

export function isFavoriteCustomer(tenantId: string, cust: string): boolean {
  const id = String(cust || "").trim();
  if (!id) return false;
  const rows = readCustomerPickerList(customerPickerKey(CUSTOMER_360_FAVORITES_KEY, tenantId));
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].cust === id) return true;
  }
  return false;
}

export type VirtualListWindow = {
  start: number;
  end: number;
  offsetY: number;
  height: number;
};

export function virtualListWindow(opts: {
  count: number;
  rowHeight?: number;
  scrollTop: number;
  viewportHeight: number;
  overscan?: number;
}): VirtualListWindow {
  const count = Math.max(0, Math.floor(Number(opts.count) || 0));
  const rowHeight = Math.max(1, Number(opts.rowHeight) || CUSTOMER_360_ROW_HEIGHT);
  const overscan = Math.max(0, Math.floor(Number(opts.overscan) || 4));
  const scrollTop = Math.max(0, Number(opts.scrollTop) || 0);
  const viewportHeight = Math.max(0, Number(opts.viewportHeight) || 0);
  if (!count) return { start: 0, end: 0, offsetY: 0, height: 0 };
  const start = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
  const visible = Math.ceil(viewportHeight / rowHeight) + overscan * 2;
  const end = Math.min(count, start + Math.max(1, visible));
  return {
    start: start,
    end: end,
    offsetY: start * rowHeight,
    height: count * rowHeight,
  };
}
