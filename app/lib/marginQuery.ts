import { parseYearMonth } from "./db";
import { ytdLytdWindow } from "./years";

export const ROLLUP_ROW_MAX = 500;
export const TOP_N = 5;
export const MONTHLY_MONTHS = 12;
export const CATALOG_MAX = 2000;
export const MIN_SALES_FOR_PCT = 1000;
export const EROSION_MIN_PTS = 1;

function emptyToNull(value: string | null) {
  const text = (value || "").trim();
  return text && text !== "all" ? text : null;
}

export function parseMarginQuery(request: Request) {
  const base = parseYearMonth(request);
  const { searchParams } = new URL(request.url);
  const ytd = ytdLytdWindow(base.year, base.month);
  return {
    startDate: base.startDate,
    endDate: base.endDate,
    salesman: base.salesman,
    branch: base.branch,
    year: base.year,
    month: base.month,
    kpiStart: ytd.ytdStart,
    kpiEnd: ytd.ytdEnd,
    prevStart: ytd.lytdStart,
    prevEnd: ytd.lytdEnd,
    vsLabel: ytd.vsLabel,
    compareYear: ytd.compareYear,
    priorYear: ytd.priorYear,
    customer: emptyToNull(searchParams.get("customer") || searchParams.get("cust")),
    product: emptyToNull(searchParams.get("product")),
    q: emptyToNull(searchParams.get("q")),
  };
}

export type MarginQuery = ReturnType<typeof parseMarginQuery> & {
  companyTag?: string | null;
};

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

/** GP% with 1 decimal, matching sales scorecard / top-products. */
export function gpPct(gp: number, sales: number) {
  if (!(sales > 0)) return null as number | null;
  return Math.round((gp / sales) * 1000) / 10;
}

export function ptsDelta(currentPct: number | null, previousPct: number | null) {
  if (currentPct == null || previousPct == null) return null as number | null;
  return Math.round((currentPct - previousPct) * 10) / 10;
}

/** GP$ given up because the current mix earns a thinner % than last year. */
export function erosionDollars(sales: number, currentPct: number | null, previousPct: number | null) {
  if (!(sales > 0) || currentPct == null || previousPct == null) return 0;
  return Math.round(((previousPct - currentPct) / 100) * sales * 100) / 100;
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
