import { parseYearMonth } from "./db";
import type { SalesmanScope } from "./auth/salesmanFilter";
import { ytdLytdWindow } from "./years";

export const TOP_N = 12;
export const CYCLE_TYPICAL_MAX = 30;
export const OPEN_ROW_MAX = 150;
export const EXCEPTION_ROW_MAX = 250;
export const EXPORT_ROW_MAX = 5000;
export const RECENT_DEMAND_DAYS = 90;
export const AGED_OPEN_DAYS = 14;

function emptyToNull(value: string | null) {
  const text = (value || "").trim();
  return text && text !== "all" ? text : null;
}

export function parseCsvList(searchParams: URLSearchParams, key: string) {
  const out: string[] = [];
  const all = searchParams.getAll(key);
  for (let i = 0; i < all.length; i++) {
    const chunks = String(all[i] || "").split(",");
    for (let j = 0; j < chunks.length; j++) {
      const t = chunks[j].trim();
      if (t && t !== "all" && out.indexOf(t) < 0) out.push(t);
    }
  }
  return out;
}

export type OpsQuery = {
  startDate: string;
  endDate: string;
  salesman: string | null;
  branch: string | null;
  productLine: string | null;
  priceGroup: string | null;
  year: number | null;
  month: number | null;
  warehouse: string | null;
  writer: string | null;
  yearInUrl: boolean;
  soStartDate: string | null;
  soEndDate: string | null;
  kpiStart: string;
  kpiEnd: string;
  prevStart: string;
  prevEnd: string;
  vsLabel: string;
  kpiLabel: string;
  companyTag?: string | null;
  tenantTags?: string[] | null;
  tenantScope?: { tenantTags?: string[] | null } | null;
};

export function opsKpiWindow(year: number | null, month: number | null) {
  if (month) {
    const w = ytdLytdWindow(year, month);
    return { ...w, kpiLabel: "MTD" };
  }
  if (year) {
    const w = ytdLytdWindow(year, null);
    return { ...w, kpiLabel: "YTD" };
  }
  const w = ytdLytdWindow(null, null);
  return { ...w, kpiLabel: "YTD" };
}

export function parseOpsQuery(request: Request, scope?: SalesmanScope | null): OpsQuery {
  const base = parseYearMonth(request, undefined, scope);
  const { searchParams } = new URL(request.url);
  const yearInUrl = Boolean(emptyToNull(searchParams.get("year")));
  const kpi = opsKpiWindow(base.year, base.month);
  return {
    startDate: base.startDate,
    endDate: base.endDate,
    salesman: base.salesman,
    branch: base.branch,
    productLine: base.productLine,
    priceGroup: base.priceGroup,
    year: base.year,
    month: base.month,
    warehouse: emptyToNull(searchParams.get("warehouse")),
    writer: emptyToNull(searchParams.get("writer")),
    yearInUrl: yearInUrl,
    soStartDate: yearInUrl ? base.startDate : null,
    soEndDate: yearInUrl ? base.endDate : null,
    kpiStart: kpi.ytdStart,
    kpiEnd: kpi.ytdEnd,
    prevStart: kpi.lytdStart,
    prevEnd: kpi.lytdEnd,
    vsLabel: kpi.vsLabel,
    kpiLabel: kpi.kpiLabel,
  };
}

export function opsInvoiceScanStart(q: { yearInUrl: boolean; startDate: string }, now = new Date()) {
  if (q.yearInUrl && q.startDate) return q.startDate;
  const ytd = now.getFullYear() + "-01-01";
  if (!q.startDate) return ytd;
  return q.startDate > ytd ? q.startDate : ytd;
}

export function num(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function text(value: unknown, fallback = "") {
  const t = String(value == null ? "" : value).trim();
  return t || fallback;
}

export function clampRate(shippedOrBo: number, ordered: number) {
  if (!(ordered > 0)) return null as number | null;
  const r = shippedOrBo / ordered;
  if (r < 0) return 0;
  if (r > 1) return 1;
  return r;
}

export function labels(rows: any[], key: string) {
  const out: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    const label = String(rows[i][key] || "").trim();
    if (label && out.indexOf(label) < 0) out.push(label);
  }
  return out;
}

export function groupTopN(rows: { label: string; value: number }[], n: number) {
  const sorted = rows.slice().sort((a, b) => b.value - a.value);
  const top: { label: string; value: number }[] = [];
  for (let i = 0; i < sorted.length && i < n; i++) top.push(sorted[i]);
  let other = 0;
  for (let i = n; i < sorted.length; i++) other += sorted[i].value;
  if (other > 0) top.push({ label: "Other", value: other });
  return top;
}

/**
 * Open-backorder headline totals. The line list is capped (oldest first);
 * dollars, qty, line count, and average age come from the full matching book
 * when the SQL window aggregates are present.
 */
export function openBackorderBookTotals(
  first: {
    total_rows?: unknown;
    total_open_amt?: unknown;
    total_qty?: unknown;
    total_avg_age?: unknown;
  } | null,
  preview: { orderNum: string; orderAge: number; openAmt: number; qtyBo: number }[]
) {
  const previewLines = preview.length;
  const matching = first && first.total_rows != null && first.total_rows !== "" ? num(first.total_rows) : previewLines;
  const book = !!(first && first.total_rows != null && first.total_rows !== "");
  const seen: Record<string, boolean> = {};
  let orders = 0;
  let previewAge = 0;
  let previewAmt = 0;
  let previewQty = 0;
  for (let i = 0; i < preview.length; i++) {
    const row = preview[i];
    if (!seen[row.orderNum]) {
      seen[row.orderNum] = true;
      orders += 1;
    }
    previewAge += row.orderAge;
    previewAmt += row.openAmt;
    previewQty += row.qtyBo;
  }
  return {
    orders: orders,
    lines: matching,
    previewLines: previewLines,
    matchingLines: matching,
    orderAge: book ? num(first && first.total_avg_age) : previewLines ? previewAge / previewLines : 0,
    openAmt: book ? num(first && first.total_open_amt) : previewAmt,
    qtyBo: book ? num(first && first.total_qty) : previewQty,
  };
}

export function trendLabel(current: number | null, previous: number | null, vsLabel: string) {
  if (current == null || previous == null || !(previous > 0)) {
    return { text: undefined as string | undefined, up: undefined as boolean | undefined };
  }
  const pct = ((current - previous) / previous) * 100;
  const rounded = Math.round(pct * 10) / 10;
  return {
    text: (rounded >= 0 ? "+" : "") + rounded + "% vs " + vsLabel,
    up: rounded >= 0,
  };
}

export function isoDay(value: unknown) {
  const t = String(value == null ? "" : value).trim();
  if (!t) return "";
  if (/^[0-9]{4}-[0-9]{2}-[0-9]{2}/.test(t)) return t.slice(0, 10);
  return t;
}

export function pctLabel(rate: number | null) {
  if (rate == null || !Number.isFinite(rate)) return "—";
  return (rate * 100).toFixed(1) + "%";
}
