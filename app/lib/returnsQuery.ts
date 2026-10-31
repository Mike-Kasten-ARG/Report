// @ts-nocheck
import { parseYearMonth } from "./db";
import type { SalesmanScope } from "./auth/salesmanFilter";
import { ytdLytdWindow } from "./years";

export const LINE_ROW_MAX = 400;
export const ROLLUP_ROW_MAX = 500;
export const TOP_N = 5;
export const MONTHLY_MONTHS = 12;
export const CATALOG_MAX = 2000;

function emptyToNull(value: string | null) {
  const text = (value || "").trim();
  return text && text !== "all" ? text : null;
}

export function parseReturnsQuery(request: Request, scope?: SalesmanScope | null) {
  const base = parseYearMonth(request, undefined, scope);
  const { searchParams } = new URL(request.url);
  const ytd = ytdLytdWindow(base.year, base.month);
  const rawPage = parseInt(searchParams.get("page") || "0", 10);
  return {
    startDate: base.startDate,
    endDate: base.endDate,
    salesman: base.salesman,
    branch: base.branch,
    productLine: base.productLine,
    priceGroup: base.priceGroup,
    year: base.year,
    month: base.month,
    kpiStart: ytd.ytdStart,
    kpiEnd: ytd.ytdEnd,
    prevStart: ytd.lytdStart,
    prevEnd: ytd.lytdEnd,
    vsLabel: ytd.vsLabel,
    compareYear: ytd.compareYear,
    customer: emptyToNull(searchParams.get("customer") || searchParams.get("cust")),
    product: base.product,
    q: emptyToNull(searchParams.get("q")),
    sort: emptyToNull(searchParams.get("sort")),
    page: Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 0,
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
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.getUTCFullYear() + "-" + pad2(value.getUTCMonth() + 1) + "-" + pad2(value.getUTCDate());
  }
  const t = String(value == null ? "" : value).trim();
  if (!t) return "";
  if (/^[0-9]{4}-[0-9]{2}-[0-9]{2}/.test(t)) return t.slice(0, 10);
  const mdy = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (mdy) {
    let year = parseInt(mdy[3], 10);
    if (year < 100) year += year >= 70 ? 1900 : 2000;
    return String(year) + "-" + pad2(parseInt(mdy[1], 10)) + "-" + pad2(parseInt(mdy[2], 10));
  }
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

export function clampRate(part: number, whole: number) {
  if (!(whole > 0)) return null as number | null;
  const r = part / whole;
  if (r < 0) return 0;
  return r;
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

export function pad2(n: number) {
  return n < 10 ? "0" + n : String(n);
}

const LINE_SORT = ["date", "invoice", "customer", "salesman", "branch", "product", "qty", "absQty", "sales", "gp"];

export function lineSortKey(raw: string | null) {
  const t = String(raw || "").trim();
  const base = t.replace(/:asc|:desc/gi, "");
  if (base && LINE_SORT.indexOf(base) >= 0) return base;
  return "date";
}

export function lineSortDir(raw: string | null) {
  const t = String(raw || "").trim().toLowerCase();
  if (t.indexOf("asc") >= 0) return "asc";
  return "desc";
}
