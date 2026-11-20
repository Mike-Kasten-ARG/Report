export const YOY_PRIOR_YEARS = 2;

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

function asOfParts(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const num = (type: string) => {
    const part = parts.filter((p) => p.type === type)[0];
    return parseInt(part ? part.value : "0", 10);
  };
  return { year: num("year"), month: num("month"), day: num("day") };
}

function lastDayOfMonth(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function isoDay(year: number, month: number, day: number) {
  const max = lastDayOfMonth(year, month);
  return `${year}-${pad2(month)}-${pad2(day > max ? max : day)}`;
}

/** America/New_York calendar Y-M-D. Shared as-of / review stamp — not a fake UTC clock. */
export function nyCalendarIso(now = new Date()) {
  const asOf = asOfParts(now);
  return isoDay(asOf.year, asOf.month, asOf.day);
}

/**
 * Product "today" in SQL. Neon tagged SQL cannot bind this — inline it or
 * concatenate it as a raw fragment (sql.unsafe). Do not ${} interpolate.
 */
export const NY_TODAY_SQL = "(now() AT TIME ZONE 'America/New_York')::date";

/** Same fragment as NY_TODAY_SQL, with an optional pinned now() expression. */
export function nyTodaySql(nowExpr = "now()"): string {
  return "(" + nowExpr + " AT TIME ZONE 'America/New_York')::date";
}

export function nyCalendarParts(now = new Date()) {
  return asOfParts(now);
}

/** Keep a post-login path and set the year filter when it is not already set. */
export function withCurrentYearFilter(href: string, now = new Date()) {
  const raw = String(href || "/");
  const hashIndex = raw.indexOf("#");
  const withoutHash = hashIndex >= 0 ? raw.slice(0, hashIndex) : raw;
  const hash = hashIndex >= 0 ? raw.slice(hashIndex) : "";
  const qIndex = withoutHash.indexOf("?");
  const path = qIndex >= 0 ? withoutHash.slice(0, qIndex) : withoutHash;
  const params = new URLSearchParams(qIndex >= 0 ? withoutHash.slice(qIndex + 1) : "");
  if (!params.get("year")) params.set("year", String(nyCalendarParts(now).year));
  const qs = params.toString();
  return (path || "/") + (qs ? "?" + qs : "") + hash;
}

/** Ask tools: omitted / all year defaults to the current America/New_York calendar year. */
export function defaultAskYear(value: unknown, now = new Date()): string {
  const raw = String(value == null ? "" : value).trim();
  if (raw && raw.toLowerCase() !== "all") return raw;
  return String(asOfParts(now).year);
}

/** Never let a filter / book-through window run past today's NY calendar date. */
export function capIsoToNyToday(iso: string, now = new Date()) {
  const today = nyCalendarIso(now);
  return iso > today ? today : iso;
}

/** Strict YYYY-MM-DD calendar day. Rejects paths, timestamps, and impossible dates. */
export function parseExplicitIsoDay(raw: string | null | undefined): string | null {
  const text = String(raw == null ? "" : raw).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const y = parseInt(text.slice(0, 4), 10);
  const m = parseInt(text.slice(5, 7), 10);
  const d = parseInt(text.slice(8, 10), 10);
  if (!y || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const iso = isoDay(y, m, d);
  return iso === text ? iso : null;
}

/**
 * Explicit drill `from`/`to` window. Wins over sidebar year/month when both
 * bounds are valid ISO days. Caps the end at NY today. Swaps inverted ranges.
 */
export function explicitDateRange(
  fromRaw: string | null | undefined,
  toRaw: string | null | undefined,
  now = new Date()
): { startDate: string; endDate: string } | null {
  const from = parseExplicitIsoDay(fromRaw);
  const to = parseExplicitIsoDay(toRaw);
  if (!from || !to) return null;
  const start = from <= to ? from : to;
  const rawEnd = from <= to ? to : from;
  const end = capIsoToNyToday(rawEnd, now);
  if (start > end) return null;
  return { startDate: start, endDate: end };
}

export function yoyYearWindow(now = new Date()) {
  const asOf = asOfParts(now);
  const currentYear = asOf.year;
  const startYear = currentYear - YOY_PRIOR_YEARS;
  const years: number[] = [];
  for (let year = startYear; year <= currentYear; year++) {
    years.push(year);
  }
  return {
    currentYear,
    startYear,
    years,
    startDate: `${startYear}-01-01`,
    endDate: isoDay(asOf.year, asOf.month, asOf.day),
  };
}

export function sidebarYears(now = new Date()) {
  return yoyYearWindow(now).years.slice().reverse();
}

/** YTD vs the same calendar span last year (LYTD). Incomplete years/months stop at as-of date. */
export function ytdLytdWindow(
  year: number | null,
  month: number | null,
  now = new Date()
) {
  const asOf = asOfParts(now);
  const compareYear = year || asOf.year;
  const priorYear = compareYear - 1;

  if (month) {
    const monthComplete =
      compareYear < asOf.year || (compareYear === asOf.year && month < asOf.month);
    const throughDay = monthComplete
      ? lastDayOfMonth(compareYear, month)
      : compareYear === asOf.year && month === asOf.month
        ? asOf.day
        : lastDayOfMonth(compareYear, month);
    return {
      ytdStart: isoDay(compareYear, month, 1),
      ytdEnd: isoDay(compareYear, month, throughDay),
      lytdStart: isoDay(priorYear, month, 1),
      lytdEnd: isoDay(priorYear, month, throughDay),
      compareYear,
      priorYear,
      vsLabel: "LMTD",
    };
  }

  const yearComplete = compareYear < asOf.year;
  const ytdEnd = yearComplete
    ? isoDay(compareYear, 12, 31)
    : compareYear === asOf.year
      ? isoDay(compareYear, asOf.month, asOf.day)
      : isoDay(compareYear, 12, 31);

  const endParts = ytdEnd.split("-");
  const endMonth = parseInt(endParts[1], 10);
  const endDay = parseInt(endParts[2], 10);
  return {
    ytdStart: isoDay(compareYear, 1, 1),
    ytdEnd,
    lytdStart: isoDay(priorYear, 1, 1),
    lytdEnd: isoDay(priorYear, endMonth, endDay),
    compareYear,
    priorYear,
    vsLabel: "LYTD",
  };
}

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export type ScoreTrendWindow = {
  year: number;
  month: number;
  label: string;
  start: string;
  end: string;
  lyStart: string;
  lyEnd: string;
  ytdMode: boolean;
};

function throughDay(
  compareYear: number,
  compareMonth: number,
  asOf: { year: number; month: number; day: number }
) {
  const monthComplete =
    compareYear < asOf.year || (compareYear === asOf.year && compareMonth < asOf.month);
  if (monthComplete) return lastDayOfMonth(compareYear, compareMonth);
  if (compareYear === asOf.year && compareMonth === asOf.month) return asOf.day;
  return lastDayOfMonth(compareYear, compareMonth);
}

/** Last `count` calendar months ending at the selected/as-of month, oldest first. */
export function trailingScoreMonths(
  year: number | null,
  month: number | null,
  count = 6,
  now = new Date()
): { year: number; month: number }[] {
  const asOf = asOfParts(now);
  let y = year || asOf.year;
  let m = month ? month : year && year < asOf.year ? 12 : asOf.month;
  const out: { year: number; month: number }[] = [];
  for (let i = 0; i < count; i++) {
    out.push({ year: y, month: m });
    m -= 1;
    if (m < 1) {
      m = 12;
      y -= 1;
    }
  }
  out.reverse();
  return out;
}

export function monthShortLabel(year: number, month: number) {
  const name = MONTH_SHORT[month - 1] || String(month);
  return name + " " + String(year);
}

/**
 * Previous 6 months of comparable score windows.
 * Month filter: each point is that calendar month vs the same month last year.
 * All months (YTD): each point is YTD through that month vs LYTD through that month.
 */
export function trailingScoreWindows(
  year: number | null,
  month: number | null,
  now = new Date(),
  ytdModeOverride?: boolean
): ScoreTrendWindow[] {
  const asOf = asOfParts(now);
  const ytdMode = ytdModeOverride == null ? !month : ytdModeOverride;
  const months = trailingScoreMonths(year, month, 6, now);
  const out: ScoreTrendWindow[] = [];
  for (let i = 0; i < months.length; i++) {
    const sm = months[i];
    const day = throughDay(sm.year, sm.month, asOf);
    if (ytdMode) {
      out.push({
        year: sm.year,
        month: sm.month,
        label: monthShortLabel(sm.year, sm.month),
        start: isoDay(sm.year, 1, 1),
        end: isoDay(sm.year, sm.month, day),
        lyStart: isoDay(sm.year - 1, 1, 1),
        lyEnd: isoDay(sm.year - 1, sm.month, day),
        ytdMode: true,
      });
    } else {
      out.push({
        year: sm.year,
        month: sm.month,
        label: monthShortLabel(sm.year, sm.month),
        start: isoDay(sm.year, sm.month, 1),
        end: isoDay(sm.year, sm.month, day),
        lyStart: isoDay(sm.year - 1, sm.month, 1),
        lyEnd: isoDay(sm.year - 1, sm.month, day),
        ytdMode: false,
      });
    }
  }
  return out;
}

function addIsoDaysUtc(iso: string, days: number) {
  const y = parseInt(iso.slice(0, 4), 10);
  const m = parseInt(iso.slice(5, 7), 10);
  const d = parseInt(iso.slice(8, 10), 10);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return isoDay(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

function priorIso(iso: string) {
  return addIsoDaysUtc(iso, -1);
}

/** Sunday on or before an America/New_York calendar ISO date. Uses UTC date math on Y-M-D, not the host TZ. */
export function sundayOnOrBefore(iso: string) {
  const y = parseInt(iso.slice(0, 4), 10);
  const m = parseInt(iso.slice(5, 7), 10);
  const d = parseInt(iso.slice(8, 10), 10);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return addIsoDaysUtc(iso, -dow);
}

/**
 * Sunday–Saturday week containing as-of (this week ends at as-of when incomplete),
 * last-week-to-date (same elapsed days last week), and the prior complete
 * Sunday–Saturday week as a full-week reference.
 *
 * MTD/YTD already compare matched elapsed periods. This week (Sun through as-of)
 * follows the same rule: Tuesday compares Sun–Tue vs prior Sun–Tue, not vs the
 * full prior Sun–Sat. When as-of is Saturday, LWTD equals last full week.
 */
export function weekSalesWindows(asOfIso: string) {
  const thisWeekStart = sundayOnOrBefore(asOfIso);
  const lastWeekEnd = addIsoDaysUtc(thisWeekStart, -1);
  const lastWeekStart = addIsoDaysUtc(lastWeekEnd, -6);
  const elapsedDays = inclusiveIsoDays(thisWeekStart, asOfIso);
  const lastWeekToDateEnd = addIsoDaysUtc(lastWeekStart, Math.max(elapsedDays, 1) - 1);
  return {
    thisWeekStart: thisWeekStart,
    thisWeekEnd: asOfIso,
    lastWeekToDateStart: lastWeekStart,
    lastWeekToDateEnd: lastWeekToDateEnd,
    lastWeekStart: lastWeekStart,
    lastWeekEnd: lastWeekEnd,
  };
}

/** Same (curr − prev) / |prev| ratio MTD/YTD and week KPIs use. */
export function briefPctChange(curr: number, prev: number) {
  if (!prev) return curr ? 1 : 0;
  return (curr - prev) / Math.abs(prev);
}

/** UI trend rounding: one decimal percent point (e.g. -0.4068 → -40.7). */
export function briefTrendPctPoints(pct: number) {
  return Math.round(pct * 1000) / 10;
}

/**
 * First-paint invoice scan start: this year, plus last week when it straddles Jan 1.
 * Never a full prior-year scan (LMTD/LYTD stay on slices).
 */
export function briefSalesScanStart(w: { ytdStart: string; lastWeekStart: string }) {
  return w.lastWeekStart < w.ytdStart ? w.lastWeekStart : w.ytdStart;
}

/**
 * CEO windows: yesterday, this week vs last-week-to-date, last full week,
 * MTD vs last-month-to-date, YTD vs last-year-to-date.
 * Sidebar year/month shift the as-of date; empty filters use today (America/New_York).
 */
export function executiveWindows(year: number | null, month: number | null, now = new Date()) {
  const asOf = asOfParts(now);
  const live = !year && !month;
  const y = year || asOf.year;
  const m = month || (year && year < asOf.year ? 12 : asOf.month);
  const sameMonthLive = y === asOf.year && m === asOf.month;
  const d = live || sameMonthLive ? asOf.day : lastDayOfMonth(y, m);
  const asOfIso = isoDay(y, m, d);
  const yesterday = priorIso(asOfIso);
  const weeks = weekSalesWindows(asOfIso);

  let lmMonth = m - 1;
  let lmYear = y;
  if (lmMonth < 1) {
    lmMonth = 12;
    lmYear -= 1;
  }
  const lmDay = d > lastDayOfMonth(lmYear, lmMonth) ? lastDayOfMonth(lmYear, lmMonth) : d;

  return {
    asOf: asOfIso,
    yesterday: yesterday,
    thisWeekStart: weeks.thisWeekStart,
    thisWeekEnd: weeks.thisWeekEnd,
    lastWeekToDateStart: weeks.lastWeekToDateStart,
    lastWeekToDateEnd: weeks.lastWeekToDateEnd,
    lastWeekStart: weeks.lastWeekStart,
    lastWeekEnd: weeks.lastWeekEnd,
    mtdStart: isoDay(y, m, 1),
    mtdEnd: asOfIso,
    lmtdStart: isoDay(lmYear, lmMonth, 1),
    lmtdEnd: isoDay(lmYear, lmMonth, lmDay),
    ytdStart: isoDay(y, 1, 1),
    ytdEnd: asOfIso,
    lytdStart: isoDay(y - 1, 1, 1),
    lytdEnd: isoDay(y - 1, m, d > lastDayOfMonth(y - 1, m) ? lastDayOfMonth(y - 1, m) : d),
    year: y,
    month: m,
  };
}

export function trendScanBounds(windows: ScoreTrendWindow[]) {
  let start = windows[0].start;
  let end = windows[0].end;
  for (let i = 0; i < windows.length; i++) {
    const w = windows[i];
    if (w.start < start) start = w.start;
    if (w.lyStart < start) start = w.lyStart;
    if (w.end > end) end = w.end;
    if (w.lyEnd > end) end = w.lyEnd;
  }
  return { start: start, end: end };
}

/**
 * Shift a calendar ISO date back one year. Feb 29 clamps to Feb 28.
 * Not used for Invoice Overview KPI "vs prior period" (see priorEquivalentPeriod).
 */
export function shiftIsoOneYear(iso: string): string {
  const raw = String(iso || "").trim();
  const y = parseInt(raw.slice(0, 4), 10);
  const m = parseInt(raw.slice(5, 7), 10);
  const d = parseInt(raw.slice(8, 10), 10);
  if (!y || !m || !d) return raw;
  return isoDay(y - 1, m, d);
}

/** Inclusive calendar-day count between two YYYY-MM-DD dates (UTC Y-M-D math). */
export function inclusiveIsoDays(startDate: string, endDate: string): number {
  const start = String(startDate || "").trim();
  const end = String(endDate || "").trim();
  const sy = parseInt(start.slice(0, 4), 10);
  const sm = parseInt(start.slice(5, 7), 10);
  const sd = parseInt(start.slice(8, 10), 10);
  const ey = parseInt(end.slice(0, 4), 10);
  const em = parseInt(end.slice(5, 7), 10);
  const ed = parseInt(end.slice(8, 10), 10);
  if (!sy || !sm || !sd || !ey || !em || !ed) return 0;
  const ms = Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd);
  return Math.round(ms / 86400000) + 1;
}

/**
 * Invoice Overview KPI "vs prior period".
 *
 * Choice: exact inclusive day-count arithmetic. The prior window is the same
 * number of calendar days ending the day before `startDate`. That is always
 * non-overlapping and of equal length.
 *
 * Calendar-aligned shift-by-range-length (e.g. 2024-01-01..2026-10-17 →
 * 2021-01-01..2023-10-17) is non-overlapping but not equal length when a leap
 * day sits in only one window (1020 vs 1021 days here). Month-end and leap
 * days are handled by UTC Y-M-D day arithmetic — no year/month clamp — so
 * Feb 29 and Jan 31 stay exact day counts instead of mapping onto a missing
 * calendar date.
 */
export function priorEquivalentPeriod(startDate: string, endDate: string) {
  const days = inclusiveIsoDays(startDate, endDate);
  if (days <= 0) {
    return { start: startDate, end: endDate };
  }
  const priorEnd = addIsoDaysUtc(startDate, -1);
  const priorStart = addIsoDaysUtc(priorEnd, -(days - 1));
  return { start: priorStart, end: priorEnd };
}

export const INVOICE_KPI_PRIOR_PERIOD_LABEL = "prior period";
export const INVOICE_KPI_NO_PRIOR_LABEL = "No prior-period data";

/** Normalize a SQL/Date/ISO value to YYYY-MM-DD, or null. */
export function calendarIsoDay(value: unknown): string | null {
  if (value == null || value === "") return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return isoDay(value.getUTCFullYear(), value.getUTCMonth() + 1, value.getUTCDate());
  }
  const text = String(value).trim();
  const m = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? m[1] + "-" + m[2] + "-" + m[3] : null;
}

/**
 * Prior window is incomplete when there is no invoice data, or the tenant's
 * first invoice (MIN inv_date for the same KPI filters) is after priorStart.
 * priorStart === first invoice date is complete (boundary).
 */
export function invoiceKpiPriorCoverage(priorStart: string, firstDataDate: string | null) {
  const first = calendarIsoDay(firstDataDate);
  return {
    firstDataDate: first,
    priorIncomplete: first == null || priorStart < first,
  };
}

export function invoiceKpiCompareTooltip(
  priorStart: string,
  priorEnd: string,
  coverage?: { firstDataDate: string | null; priorIncomplete: boolean }
) {
  const base = "Compared " + priorStart + " to " + priorEnd;
  if (!coverage || !coverage.priorIncomplete) return base;
  if (coverage.firstDataDate) return base + " — data starts " + coverage.firstDataDate;
  return base + " — no invoice data";
}

export function invoiceKpiCompare(startDate: string, endDate: string) {
  const prior = priorEquivalentPeriod(startDate, endDate);
  return {
    priorStart: prior.start,
    priorEnd: prior.end,
    vsLabel: INVOICE_KPI_PRIOR_PERIOD_LABEL,
    tooltip: invoiceKpiCompareTooltip(prior.start, prior.end),
  };
}

export function invoiceKpiCompareWithCoverage(
  startDate: string,
  endDate: string,
  firstDataDate: string | null
) {
  const compare = invoiceKpiCompare(startDate, endDate);
  const coverage = invoiceKpiPriorCoverage(compare.priorStart, firstDataDate);
  return {
    priorStart: compare.priorStart,
    priorEnd: compare.priorEnd,
    vsLabel: compare.vsLabel,
    firstDataDate: coverage.firstDataDate,
    priorIncomplete: coverage.priorIncomplete,
    tooltip: invoiceKpiCompareTooltip(compare.priorStart, compare.priorEnd, coverage),
  };
}

export function invoiceKpiTrend(
  current: number,
  previous: number,
  compare: { vsLabel: string; tooltip: string; priorIncomplete: boolean }
) {
  if (compare.priorIncomplete) {
    return {
      text: INVOICE_KPI_NO_PRIOR_LABEL,
      up: undefined as boolean | undefined,
      title: compare.tooltip,
    };
  }
  if (previous <= 0) {
    return { text: undefined as string | undefined, up: undefined as boolean | undefined, title: undefined as string | undefined };
  }
  const pct = ((current - previous) / previous) * 100;
  const rounded = Math.round(pct * 10) / 10;
  return {
    text: `${rounded >= 0 ? "+" : ""}${rounded}% vs ${compare.vsLabel}`,
    up: rounded >= 0,
    title: compare.tooltip,
  };
}
