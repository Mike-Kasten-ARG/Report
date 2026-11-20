import { DEMAND_WEEKS } from "./inventoryQuery";

export type DemandPoint = { week: string; units: number; sales: number };

/**
 * Calendar date as YYYY-MM-DD from an ISO date, Date, or JS Date.toString() dump.
 * Inventory week keys must stay sortable by this value, never by "Aug 3".
 */
export function normalizeWeekIso(value: unknown): string {
  if (value instanceof Date && !isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  const t = String(value == null ? "" : value).trim();
  if (!t) return "";
  if (/^[0-9]{4}-[0-9]{2}-[0-9]{2}/.test(t)) return t.slice(0, 10);
  if (/GMT/i.test(t) || /^(Sun|Mon|Tue|Wed|Thu|Fri|Sat)\s/.test(t)) {
    const dumped = new Date(t);
    if (!isNaN(dumped.getTime())) return dumped.toISOString().slice(0, 10);
  }
  const parsed = new Date(t);
  if (!isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  return "";
}

function utcYmd(year: number, monthIndex: number, day: number) {
  return new Date(Date.UTC(year, monthIndex, day));
}

function addUtcDays(date: Date, days: number) {
  return utcYmd(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + days);
}

/** Monday of the ISO week containing `date` (Postgres date_trunc('week')). */
export function isoMondayOf(value: Date | string): Date {
  const raw = value instanceof Date ? value : new Date(value);
  const date = utcYmd(raw.getUTCFullYear(), raw.getUTCMonth(), raw.getUTCDate());
  const day = date.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  return addUtcDays(date, diff);
}

export function lastDemandWeekStarts(now: Date | string, weekCount = DEMAND_WEEKS): string[] {
  const end = isoMondayOf(now);
  const out: string[] = [];
  for (let i = weekCount - 1; i >= 0; i--) {
    out.push(addUtcDays(end, -i * 7).toISOString().slice(0, 10));
  }
  return out;
}

/**
 * Group demand by ISO week date, fill every week in the 12-week window with 0,
 * and sort by that date — not by a formatted month label.
 */
export function fillAndSortDemandSeries(
  rows: { week?: unknown; units?: unknown; sales?: unknown }[],
  now?: Date | string
): DemandPoint[] {
  const map: Record<string, DemandPoint> = {};
  for (let i = 0; i < (rows || []).length; i++) {
    const week = normalizeWeekIso(rows[i].week);
    if (!week) continue;
    if (!Object.prototype.hasOwnProperty.call(map, week)) {
      map[week] = { week: week, units: 0, sales: 0 };
    }
    map[week].units += Number(rows[i].units) || 0;
    map[week].sales += Number(rows[i].sales) || 0;
  }
  const starts = lastDemandWeekStarts(now || new Date());
  const out: DemandPoint[] = [];
  for (let i = 0; i < starts.length; i++) {
    const week = starts[i];
    out.push(map[week] || { week: week, units: 0, sales: 0 });
  }
  return out;
}

/** Chart rows keep the ISO week for sort/drill and a separate display label. */
export function toDemandChartSeries(
  rows: { week?: unknown; units?: unknown; sales?: unknown }[],
  labelOf: (iso: string) => string,
  now?: Date | string
): (DemandPoint & { label: string })[] {
  const series = fillAndSortDemandSeries(rows, now);
  return series.map((row) => ({ ...row, label: labelOf(row.week) }));
}

/**
 * CHAR warehouse codes are space-padded; value-table columns are '01'..'08'
 * while status.whse_num may be '2' or '02'. Group and filter on this key.
 */
export function normalizeWarehouseKey(value: unknown): string {
  const t = String(value == null ? "" : value).trim();
  if (!t) return "Unknown";
  if (/^[0-9]+$/.test(t)) {
    const stripped = t.replace(/^0+/, "");
    return stripped || "0";
  }
  return t;
}

export function warehouseMatches(value: unknown, selected: string[]) {
  if (!selected.length) return true;
  const key = normalizeWarehouseKey(value);
  for (let i = 0; i < selected.length; i++) {
    if (normalizeWarehouseKey(selected[i]) === key) return true;
  }
  return false;
}

export function groupWarehouseDonut(
  cells: { warehouse?: unknown; oh?: number; value?: number }[],
  key: "oh" | "value"
): { label: string; value: number }[] {
  const map: Record<string, number> = {};
  const labels: string[] = [];
  for (let i = 0; i < (cells || []).length; i++) {
    const label = normalizeWarehouseKey(cells[i].warehouse);
    if (!Object.prototype.hasOwnProperty.call(map, label)) {
      map[label] = 0;
      labels.push(label);
    }
    map[label] += Number(cells[i][key]) || 0;
  }
  const rows: { label: string; value: number }[] = [];
  for (let i = 0; i < labels.length; i++) {
    if (map[labels[i]] !== 0) rows.push({ label: labels[i], value: map[labels[i]] });
  }
  rows.sort((a, b) => {
    const an = parseInt(a.label, 10);
    const bn = parseInt(b.label, 10);
    const aNum = Number.isFinite(an) && String(an) === a.label;
    const bNum = Number.isFinite(bn) && String(bn) === b.label;
    if (aNum && bNum) return an - bn;
    return b.value - a.value;
  });
  return rows;
}

export const INV_VALUE_WHSE_CODES = ["01", "02", "03", "04", "05", "06", "07", "08"] as const;

/** Columns that exist on public.nte_inventory_value. There is no id. */
export const NTE_INVENTORY_VALUE_COLUMNS = [
  "tenant_id",
  "prod_num",
  "loaded_at",
  ...INV_VALUE_WHSE_CODES.flatMap((code) => [code + "_oh", code + "_stock_value"]),
] as const;

/** Postgres DISTINCT ON grain: latest load per tenant + product. No id column. */
export const INV_VALUE_DEDUP_SQL = {
  distinctOn: "DISTINCT ON (TRIM(v.tenant_id::text), TRIM(v.prod_num))",
  orderBy: "ORDER BY TRIM(v.tenant_id::text), TRIM(v.prod_num), v.loaded_at DESC NULLS LAST",
};

export type InventoryValueSnapshotRow = {
  tenant_id?: unknown;
  prod_num?: unknown;
  loaded_at?: unknown;
  [key: string]: unknown;
};

function stampMs(value: unknown): number {
  if (value instanceof Date && !isNaN(value.getTime())) return value.getTime();
  const t = Date.parse(String(value == null ? "" : value));
  return Number.isFinite(t) ? t : 0;
}

export function inventoryValueProdKey(prodNum: unknown): string {
  const t = String(prodNum == null ? "" : prodNum).trim();
  return t || "Unknown";
}

function foldInventorySkuPart(value: unknown): string {
  return String(value == null ? "" : value).trim().toLowerCase();
}

/** Match-only tenant+SKU grain. Case-folded; empty tenant stays a distinct key. Do not split this for display. */
export function inventorySkuKey(tenant: unknown, prod: unknown): string {
  return foldInventorySkuPart(tenant) + "\t" + inventoryValueProdKey(prod).toLowerCase();
}

/** UTF-16 code-unit order. Locale-independent; do not use unpinned localeCompare. */
function compareText(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/** Stable SKU order after a metric tie: product, then tenant. */
export function compareInventorySku(
  a: { tenant?: unknown; prod?: unknown },
  b: { tenant?: unknown; prod?: unknown }
): number {
  const prod = compareText(String(a.prod == null ? "" : a.prod), String(b.prod == null ? "" : b.prod));
  if (prod) return prod;
  return compareText(String(a.tenant == null ? "" : a.tenant), String(b.tenant == null ? "" : b.tenant));
}

function inventoryValueDedupKey(row: InventoryValueSnapshotRow): string {
  return inventorySkuKey(row.tenant_id, row.prod_num);
}

/** Same pick as DISTINCT ON (tenant, prod_num) ORDER BY loaded_at DESC. */
export function pickLatestInventoryValueRows<T extends InventoryValueSnapshotRow>(rows: T[]): T[] {
  const byProd: Record<string, T> = {};
  const keys: string[] = [];
  for (let i = 0; i < (rows || []).length; i++) {
    const row = rows[i];
    const key = inventoryValueDedupKey(row);
    const prev = byProd[key];
    if (!prev) {
      byProd[key] = row;
      keys.push(key);
      continue;
    }
    if (stampMs(row.loaded_at) > stampMs(prev.loaded_at)) byProd[key] = row;
  }
  return keys.map((key) => byProd[key]);
}

function moneyCell(row: InventoryValueSnapshotRow, code: string, kind: "oh" | "stock_value"): number {
  const n = Number(row[code + "_" + kind]);
  return Number.isFinite(n) ? n : 0;
}

/** Core first-paint: one latest row per product, then sum warehouse columns. */
export function coreWarehouseTotalsFromValueRows(rows: InventoryValueSnapshotRow[]): { label: string; value: number }[] {
  const picked = pickLatestInventoryValueRows(rows);
  const cells: { warehouse: string; value: number; oh: number }[] = [];
  for (let i = 0; i < picked.length; i++) {
    const row = picked[i];
    for (let w = 0; w < INV_VALUE_WHSE_CODES.length; w++) {
      const code = INV_VALUE_WHSE_CODES[w];
      cells.push({
        warehouse: normalizeWarehouseKey(code),
        value: moneyCell(row, code, "stock_value"),
        oh: moneyCell(row, code, "oh"),
      });
    }
  }
  return groupWarehouseDonut(cells, "value");
}

/**
 * Slices path: last write wins per tenant+product+warehouse (inventoryLib cellMap).
 * Combined All must keep both tenants' shared SKUs and sum them.
 * Same-tenant whole-row duplicates still match latest-row core.
 */
export function slicesWarehouseTotalsFromValueRows(rows: InventoryValueSnapshotRow[]): { label: string; value: number }[] {
  const map: Record<string, { warehouse: string; value: number; oh: number }> = {};
  for (let i = 0; i < (rows || []).length; i++) {
    const row = rows[i];
    for (let w = 0; w < INV_VALUE_WHSE_CODES.length; w++) {
      const code = INV_VALUE_WHSE_CODES[w];
      const warehouse = normalizeWarehouseKey(code);
      map[inventorySkuKey(row.tenant_id, row.prod_num) + "\t" + warehouse] = {
        warehouse: warehouse,
        value: moneyCell(row, code, "stock_value"),
        oh: moneyCell(row, code, "oh"),
      };
    }
  }
  const cells: { warehouse: string; value: number; oh: number }[] = [];
  for (const key in map) {
    if (Object.prototype.hasOwnProperty.call(map, key)) cells.push(map[key]);
  }
  return groupWarehouseDonut(cells, "value");
}

/** Null / non-finite metrics sort after numbers in both directions. */
export function compareNullableNumber(
  a: number | null | undefined,
  b: number | null | undefined,
  dir: "asc" | "desc"
): number {
  const aNull = a == null || !Number.isFinite(Number(a));
  const bNull = b == null || !Number.isFinite(Number(b));
  if (aNull && bNull) return 0;
  if (aNull) return 1;
  if (bNull) return -1;
  const av = Number(a);
  const bv = Number(b);
  return dir === "desc" ? bv - av : av - bv;
}
