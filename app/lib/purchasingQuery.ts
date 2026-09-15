import { parseYearMonth } from "./db";
import { ytdLytdWindow } from "./years";

export const OPEN_ROW_MAX = 400;
export const LATE_ROW_MAX = 400;
export const RECEIPT_ROW_MAX = 400;
export const VENDOR_ROW_MAX = 500;
export const AGED_OPEN_DAYS = 14;
export const RECENT_RECEIPT_DAYS = 14;
export const TOP_VENDORS = 5;
export const MONTHLY_MONTHS = 12;

function emptyToNull(value: string | null) {
  const text = (value || "").trim();
  return text && text !== "all" ? text : null;
}

export type PurchasingQuery = {
  startDate: string;
  endDate: string;
  branch: string | null;
  year: number | null;
  month: number | null;
  yearInUrl: boolean;
  kpiStart: string;
  kpiEnd: string;
  prevStart: string;
  prevEnd: string;
  vsLabel: string;
  kpiLabel: string;
  vendor: string | null;
  buyer: string | null;
  warehouse: string | null;
  q: string | null;
  sort: string | null;
  po: string | null;
};

export function purchasingKpiWindow(year: number | null, month: number | null) {
  if (month) {
    const w = ytdLytdWindow(year, month);
    return { ...w, kpiLabel: "MTD" };
  }
  if (year) {
    const w = ytdLytdWindow(year, null);
    return { ...w, kpiLabel: "YTD" };
  }
  const asOf = ytdLytdWindow(null, null);
  const parts = asOf.ytdEnd.split("-");
  const currentMonth = parseInt(parts[1], 10);
  const w = ytdLytdWindow(null, currentMonth);
  return { ...w, kpiLabel: "MTD" };
}

export function parsePurchasingQuery(request: Request): PurchasingQuery {
  const base = parseYearMonth(request);
  const { searchParams } = new URL(request.url);
  const yearInUrl = Boolean(emptyToNull(searchParams.get("year")));
  const kpi = purchasingKpiWindow(base.year, base.month);
  const qRaw = (searchParams.get("q") || "").trim();
  return {
    startDate: base.startDate,
    endDate: base.endDate,
    branch: base.branch,
    year: base.year,
    month: base.month,
    yearInUrl: yearInUrl,
    kpiStart: kpi.ytdStart,
    kpiEnd: kpi.ytdEnd,
    prevStart: kpi.lytdStart,
    prevEnd: kpi.lytdEnd,
    vsLabel: kpi.vsLabel,
    kpiLabel: kpi.kpiLabel,
    vendor: emptyToNull(searchParams.get("vendor")),
    buyer: emptyToNull(searchParams.get("buyer")),
    warehouse: emptyToNull(searchParams.get("warehouse") || searchParams.get("whse")),
    q: qRaw ? qRaw : null,
    sort: emptyToNull(searchParams.get("sort")),
    po: emptyToNull(searchParams.get("po")),
  };
}

export function num(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function numOrNull(value: unknown) {
  if (value == null || value === "") return null as number | null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function text(value: unknown, fallback = "") {
  const t = String(value == null ? "" : value).trim();
  return t || fallback;
}

export function isoDay(value: unknown) {
  const t = String(value == null ? "" : value).trim();
  if (!t) return "";
  if (/^[0-9]{4}-[0-9]{2}-[0-9]{2}/.test(t)) return t.slice(0, 10);
  return t;
}

export function uniqueSorted(values: string[]) {
  const out: string[] = [];
  for (let i = 0; i < values.length; i++) {
    const v = String(values[i] || "").trim();
    if (v && out.indexOf(v) < 0) out.push(v);
  }
  out.sort();
  return out;
}

export function labels(rows: any[], key: string) {
  const out: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    const label = String(rows[i][key] || "").trim();
    if (label && out.indexOf(label) < 0) out.push(label);
  }
  return out;
}

export function clampRate(part: number, whole: number) {
  if (!(whole > 0)) return null as number | null;
  const r = part / whole;
  if (r < 0) return 0;
  if (r > 1) return 1;
  return r;
}

export function pctLabel(rate: number | null) {
  if (rate == null || !Number.isFinite(rate)) return "—";
  return (rate * 100).toFixed(1) + "%";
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

const OPEN_SORT = [
  "po_num",
  "vendor",
  "buyer",
  "branch",
  "whse",
  "po_date",
  "total_value",
  "open_value",
  "status",
  "age_days",
];

export function openSortKey(raw: string | null) {
  const t = String(raw || "").trim().toLowerCase();
  if (t && OPEN_SORT.indexOf(t) >= 0) return t;
  return "open_value";
}

export function openSortDir(raw: string | null) {
  const t = String(raw || "").trim().toLowerCase();
  if (t.indexOf("asc") >= 0) return "ASC";
  return "DESC";
}
