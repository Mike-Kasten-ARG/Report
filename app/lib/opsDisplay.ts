/**
 * Plain-language labels for Operations Dash charts.
 * Warehouse codes stay as filter keys; only the axis text changes.
 */

const NAME_KEYS = ["warehouseName", "name", "whseName", "label"];

function textOf(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

function isBareCode(value: string): boolean {
  return /^\d+$/.test(value);
}

function namedWarehouse(row?: Record<string, unknown>): string {
  if (!row) return "";
  for (let i = 0; i < NAME_KEYS.length; i++) {
    const name = textOf(row[NAME_KEYS[i]]);
    if (!name || /^unknown$/i.test(name) || isBareCode(name)) continue;
    return name;
  }
  return "";
}

/** "Atlanta" when the row has a name; otherwise "Warehouse 1" for a numeric code. */
export function warehouseChartLabel(value: unknown, row?: Record<string, unknown>): string {
  const named = namedWarehouse(row);
  if (named) return named;
  const raw = textOf(value);
  if (!raw || /^unknown$/i.test(raw)) return "Unknown warehouse";
  if (isBareCode(raw)) return "Warehouse " + raw;
  return raw;
}

/** Chart rows use fillPct so Recharts cannot treat Fill % as SVG paint. */
export type WarehouseHeatChartRow = {
  warehouse: unknown;
  warehouseLabel: string;
  fillPct: number;
  boQty: unknown;
  oh: unknown;
  committed: unknown;
  onPo: unknown;
  avail: unknown;
};

function heatFillPct(row: Record<string, unknown>): number {
  const raw = row.fillPct != null ? row.fillPct : row.fill;
  const n = Number(raw);
  return Number.isFinite(n) ? n : 0;
}

export function warehouseHeatChartRows(heat: unknown): WarehouseHeatChartRow[] {
  const src = Array.isArray(heat) ? heat : [];
  const rows: WarehouseHeatChartRow[] = [];
  for (let i = 0; i < src.length; i++) {
    const row = src[i] && typeof src[i] === "object" ? (src[i] as Record<string, unknown>) : {};
    rows.push({
      warehouse: row.warehouse,
      warehouseLabel: warehouseChartLabel(row.warehouse, row),
      fillPct: heatFillPct(row),
      boQty: row.boQty,
      oh: row.oh,
      committed: row.committed,
      onPo: row.onPo,
      avail: row.avail,
    });
  }
  return rows;
}
