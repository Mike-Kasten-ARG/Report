/**
 * Plain-language labels for Operations Dash charts.
 * Warehouse codes stay as filter keys; only the axis text changes.
 */

import { formatNumber } from "./format/display";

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
export type FillRatesChartRow = {
  yearmonth: string;
  fillPct: number;
  bo: number;
  invoices: number;
};

/** Shared Fill & Rates line row — core, slices, and the chart all emit fillPct, never fill. */
export function fillRatesChartRow(
  yearmonth: string,
  fillRate: number | null,
  boRate: number | null,
  invoices?: number
): FillRatesChartRow {
  return {
    yearmonth: yearmonth,
    fillPct: fillRate == null ? 0 : fillRate * 100,
    bo: boRate == null ? 0 : boRate * 100,
    invoices: invoices || 0,
  };
}

export function fillRatesChartRows(rates: unknown): { yearmonth: string; fillPct: number; bo: number }[] {
  const src = Array.isArray(rates) ? rates : [];
  const rows: { yearmonth: string; fillPct: number; bo: number }[] = [];
  for (let i = 0; i < src.length; i++) {
    const row = src[i] && typeof src[i] === "object" ? (src[i] as Record<string, unknown>) : {};
    const fillPct = Number(row.fillPct);
    const bo = Number(row.bo);
    rows.push({
      yearmonth: String(row.yearmonth == null ? "" : row.yearmonth),
      fillPct: Number.isFinite(fillPct) ? fillPct : 0,
      bo: Number.isFinite(bo) ? bo : 0,
    });
  }
  return rows;
}

/** Tooltip for mixed warehouse heat series. Fill % matches Fill & Rates (1 decimal). */
export function formatWarehouseHeatTooltip(value: unknown, name: unknown): string {
  const n = Number(value || 0);
  const finite = Number.isFinite(n) ? n : 0;
  if (String(name) === "Fill %") return finite.toFixed(1) + "%";
  return formatNumber(finite, { digits: 0, empty: "0" });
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
