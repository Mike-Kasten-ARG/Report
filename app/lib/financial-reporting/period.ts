/**
 * Calendar month ↔ fiscal period resolution from existing GL period rows.
 * Fiscal year/period live on nte_glb (fiscal_year + per01..per12 / fiscal01).
 */

import { formatMonth } from "../format/display";
import { actualCalendarKeysFromPeriods, currentCalendarMonthKey } from "../glAsOf";
import { fiscalYearNum, type GlPeriod } from "../glLib";
import { periodYear } from "../glStatement";
import type {
  FinancialReportScope,
  ReportingPeriod,
  ReportingPeriodOption,
  ReportingPeriodQuery,
} from "./types";

export function padPeriod(n: number) {
  return n < 10 ? "0" + n : String(n);
}

/** Canonical period key other APIs/PDFs should persist. */
export function reportingPeriodKey(fiscalYear: number, fiscalPeriod: number) {
  return "fy" + fiscalYear + "-p" + padPeriod(fiscalPeriod);
}

export function calendarMonthKey(year: number, month: number) {
  return year + "-" + padPeriod(month);
}

export function parsePeriodKey(value: unknown): { fiscalYear: number; fiscalPeriod: number } | null {
  const m = String(value || "")
    .trim()
    .toLowerCase()
    .match(/^fy(\d{4})-p(\d{1,2})$/);
  if (!m) return null;
  const fiscalYear = parseInt(m[1], 10);
  const fiscalPeriod = parseInt(m[2], 10);
  if (!fiscalYear || fiscalPeriod < 1 || fiscalPeriod > 12) return null;
  return { fiscalYear: fiscalYear, fiscalPeriod: fiscalPeriod };
}

export function parseCalendarKey(value: unknown): { year: number; month: number } | null {
  const m = String(value || "")
    .trim()
    .match(/^(\d{4})-(\d{1,2})$/);
  if (!m) return null;
  const year = parseInt(m[1], 10);
  const month = parseInt(m[2], 10);
  if (year < 1900 || year > 2100 || month < 1 || month > 12) return null;
  return { year: year, month: month };
}

export function parseYearParam(value: unknown): number | null {
  const n = parseInt(String(value == null ? "" : value).trim(), 10);
  if (!Number.isInteger(n) || n < 1900 || n > 2100) return null;
  return n;
}

export function parsePeriodParam(value: unknown): number | null {
  const n = parseInt(String(value == null ? "" : value).trim(), 10);
  if (!Number.isInteger(n) || n < 1 || n > 12) return null;
  return n;
}

export function parseReportingPeriodQuery(searchParams: URLSearchParams): ReportingPeriodQuery {
  return {
    periodKey: String(searchParams.get("periodKey") || "").trim(),
    calendarKey: String(searchParams.get("cal") || "").trim(),
    fiscalYear: parseYearParam(searchParams.get("year")),
    fiscalPeriod: parsePeriodParam(searchParams.get("month")),
  };
}

/** Write year/month (fiscal, sidebar) + cal so GL pages and this selector stay aligned. */
export function reportingPeriodToSearch(period: ReportingPeriod): Record<string, string> {
  return {
    year: String(period.fiscalYear),
    month: String(period.fiscalPeriod),
    cal: period.calendarKey,
    periodKey: period.key,
  };
}

export function applyReportingPeriodParams(params: URLSearchParams, period: ReportingPeriod) {
  const next = reportingPeriodToSearch(period);
  params.set("year", next.year);
  params.set("month", next.month);
  params.set("cal", next.cal);
  params.set("periodKey", next.periodKey);
  return params;
}

function calendarFromEndDate(endDate: string, fallbackYear: number, fallbackPeriod: number) {
  const y = endDate && endDate.length >= 7 ? parseInt(endDate.slice(0, 4), 10) : 0;
  const m = endDate && endDate.length >= 7 ? parseInt(endDate.slice(5, 7), 10) : 0;
  return {
    calendarYear: y || fallbackYear,
    calendarMonth: m >= 1 && m <= 12 ? m : fallbackPeriod,
  };
}

export function periodFromGlRow(row: GlPeriod): ReportingPeriod | null {
  const fiscalYear = periodYear(row) || fiscalYearNum(row.fiscalYear);
  const fiscalPeriod = row.period || 0;
  if (!fiscalYear || fiscalPeriod < 1 || fiscalPeriod > 12) return null;
  const cal = calendarFromEndDate(row.endDate, fiscalYear, fiscalPeriod);
  const calendarKey = calendarMonthKey(cal.calendarYear, cal.calendarMonth);
  return {
    key: reportingPeriodKey(fiscalYear, fiscalPeriod),
    fiscalYear: fiscalYear,
    fiscalPeriod: fiscalPeriod,
    calendarYear: cal.calendarYear,
    calendarMonth: cal.calendarMonth,
    calendarKey: calendarKey,
    endDate: row.endDate || "",
    label: formatMonth(row.endDate || calendarKey, calendarKey),
    fiscalLabel: "FY " + fiscalYear + " P" + padPeriod(fiscalPeriod),
  };
}

/** Unique fiscal periods from GL rows, newest first. */
export function catalogReportingPeriods(periods: GlPeriod[]): ReportingPeriod[] {
  const byKey: Record<string, ReportingPeriod> = {};
  for (let i = 0; i < periods.length; i++) {
    const next = periodFromGlRow(periods[i]);
    if (!next) continue;
    const prev = byKey[next.key];
    if (!prev || (next.endDate && (!prev.endDate || next.endDate > prev.endDate))) {
      byKey[next.key] = next;
    }
  }
  const out = Object.keys(byKey).map(function (key) {
    return byKey[key];
  });
  out.sort(function (a, b) {
    if (a.fiscalYear !== b.fiscalYear) return b.fiscalYear - a.fiscalYear;
    return b.fiscalPeriod - a.fiscalPeriod;
  });
  return out;
}

function findByFiscal(catalog: ReportingPeriod[], fiscalYear: number, fiscalPeriod: number) {
  const key = reportingPeriodKey(fiscalYear, fiscalPeriod);
  for (let i = 0; i < catalog.length; i++) {
    if (catalog[i].key === key) return catalog[i];
  }
  return null;
}

function findByCalendar(catalog: ReportingPeriod[], calendarKey: string) {
  for (let i = 0; i < catalog.length; i++) {
    if (catalog[i].calendarKey === calendarKey) return catalog[i];
  }
  return null;
}

export type ResolveReportingPeriodOpts = {
  now?: Date;
  /** Calendar YYYY-MM keys that have P&L actuals. Future / budget-only months are omitted. */
  actualCalendarKeys?: string[];
  periods?: GlPeriod[];
};

function defaultPeriodAllowed(row: ReportingPeriod, capKey: string, actualKeys: string[]) {
  if (row.calendarKey > capKey) return false;
  if (actualKeys.length && actualKeys.indexOf(row.calendarKey) < 0) return false;
  return true;
}

function latestAllowed(
  catalog: ReportingPeriod[],
  capKey: string,
  actualKeys: string[],
  fiscalYear?: number
) {
  for (let i = 0; i < catalog.length; i++) {
    const row = catalog[i];
    if (fiscalYear && row.fiscalYear !== fiscalYear) continue;
    if (!defaultPeriodAllowed(row, capKey, actualKeys)) continue;
    return row;
  }
  return null;
}

function latestInFiscalYear(catalog: ReportingPeriod[], fiscalYear: number) {
  for (let i = 0; i < catalog.length; i++) {
    if (catalog[i].fiscalYear === fiscalYear) return catalog[i];
  }
  return null;
}

function resolveActualKeys(opts?: ResolveReportingPeriodOpts) {
  if (opts && opts.actualCalendarKeys && opts.actualCalendarKeys.length) return opts.actualCalendarKeys;
  if (opts && opts.periods && opts.periods.length) return actualCalendarKeysFromPeriods(opts.periods);
  return [];
}

/**
 * Resolve the selected period.
 * Sidebar year/month (fiscal) win when present so GL Dash filters stay the source of truth.
 * `cal` then `periodKey` are fallbacks; otherwise the latest actuals period
 * capped at the current calendar month (never a future / budget-only close).
 */
export function resolveReportingPeriod(
  catalog: ReportingPeriod[],
  query: ReportingPeriodQuery,
  opts?: ResolveReportingPeriodOpts
): ReportingPeriod | null {
  if (!catalog.length) return null;
  if (query.fiscalYear && query.fiscalPeriod) {
    const hit = findByFiscal(catalog, query.fiscalYear, query.fiscalPeriod);
    if (hit) return hit;
  }
  const cal = parseCalendarKey(query.calendarKey);
  if (cal) {
    const hit = findByCalendar(catalog, calendarMonthKey(cal.year, cal.month));
    if (hit) return hit;
  }
  const fromKey = parsePeriodKey(query.periodKey);
  if (fromKey) {
    const hit = findByFiscal(catalog, fromKey.fiscalYear, fromKey.fiscalPeriod);
    if (hit) return hit;
  }
  const capKey = currentCalendarMonthKey(opts && opts.now);
  const actualKeys = resolveActualKeys(opts);
  if (query.fiscalYear) {
    const hit = latestAllowed(catalog, capKey, actualKeys, query.fiscalYear);
    if (hit) return hit;
    const fallback = latestInFiscalYear(catalog, query.fiscalYear);
    if (fallback) return fallback;
  }
  const latest = latestAllowed(catalog, capKey, actualKeys);
  if (latest) return latest;
  return catalog[0];
}

export function calendarMonthOptions(catalog: ReportingPeriod[]): ReportingPeriodOption[] {
  const seen: Record<string, boolean> = {};
  const out: ReportingPeriodOption[] = [];
  for (let i = 0; i < catalog.length; i++) {
    const row = catalog[i];
    if (!row.calendarKey || seen[row.calendarKey]) continue;
    seen[row.calendarKey] = true;
    out.push({
      value: row.calendarKey,
      label: row.label + " · " + row.fiscalLabel,
    });
  }
  return out;
}

export function fiscalYearOptions(catalog: ReportingPeriod[]): ReportingPeriodOption[] {
  const seen: Record<string, boolean> = {};
  const out: ReportingPeriodOption[] = [];
  for (let i = 0; i < catalog.length; i++) {
    const y = String(catalog[i].fiscalYear);
    if (seen[y]) continue;
    seen[y] = true;
    out.push({ value: y, label: "FY " + y });
  }
  return out;
}

export function fiscalPeriodOptions(catalog: ReportingPeriod[], fiscalYear: number): ReportingPeriodOption[] {
  const out: ReportingPeriodOption[] = [];
  for (let i = 0; i < catalog.length; i++) {
    const row = catalog[i];
    if (row.fiscalYear !== fiscalYear) continue;
    out.push({
      value: String(row.fiscalPeriod),
      label: "P" + padPeriod(row.fiscalPeriod) + " · " + row.label,
    });
  }
  out.sort(function (a, b) {
    return parseInt(b.value, 10) - parseInt(a.value, 10);
  });
  return out;
}

export function emptyReportingPeriodQuery(): ReportingPeriodQuery {
  return { periodKey: "", calendarKey: "", fiscalYear: null, fiscalPeriod: null };
}

export function consolidatedReportScope(): FinancialReportScope {
  return { kind: "consolidated", branch: "" };
}

/** Sidebar `branch` → layout scope. GL numbers stay company-level; Coders 3–4 own branch layouts. */
export function parseFinancialReportScope(searchParams: URLSearchParams): FinancialReportScope {
  const branch = String(searchParams.get("branch") || "").trim();
  if (branch && branch !== "all") return { kind: "branch", branch: branch };
  return consolidatedReportScope();
}
