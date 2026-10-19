/**
 * GL "as of" / latest period is the latest month with income-statement ACTUALS,
 * capped at the current America/New_York calendar period.
 *
 * nte_glb always unpacks per01_end_bal..per12_end_bal, so MAX(period) / MAX(endDate)
 * treats empty future columns, carried BS balances, and budget-like future amounts
 * as the close. Those never count as actuals.
 *
 * Budgets live on app gl_budget_* tables, not as a type column on nte_glb.
 * App-side only — never ALTER NTE_*.
 */

import { nyCalendarParts } from "./years";
import { fiscalYearNum, monthKey, monthLabel, type GlPeriod } from "./glLib";

export const GL_ACTUALS_EPS = 0.005;

export type GlMonthKind = "actual" | "future";

function pad2(n: number) {
  return n < 10 ? "0" + n : String(n);
}

/** Current NY calendar period as YYYY-MM. */
export function currentCalendarMonthKey(now?: Date) {
  const parts = nyCalendarParts(now);
  return parts.year + "-" + pad2(parts.month);
}

export function periodIsActual(row: GlPeriod) {
  if (!row || row.statement !== "IS") return false;
  return Math.abs(row.amount || 0) > GL_ACTUALS_EPS;
}

/** Calendar YYYY-MM keys that have P&L activity (not budget-only / empty future). */
export function actualCalendarKeysFromPeriods(periods: GlPeriod[]) {
  const seen: Record<string, boolean> = {};
  const out: string[] = [];
  for (let i = 0; i < periods.length; i++) {
    const row = periods[i];
    if (!periodIsActual(row)) continue;
    const key = monthKey(row.endDate);
    if (!key || seen[key]) continue;
    seen[key] = true;
    out.push(key);
  }
  out.sort();
  return out;
}

/**
 * Latest period that has actuals, never past the current calendar month.
 * Budget-only and future-dated rows do not win.
 */
export function latestActualsMonthKey(periods: GlPeriod[], now?: Date) {
  const cap = currentCalendarMonthKey(now);
  const keys = actualCalendarKeysFromPeriods(periods);
  let latest = "";
  for (let i = 0; i < keys.length; i++) {
    if (keys[i] > cap) continue;
    if (keys[i] > latest) latest = keys[i];
  }
  return latest;
}

/** Honor an explicit FY/month, never past the latest actuals month. */
export function resolveGlAsOfMonthKey(
  periods: GlPeriod[],
  year?: number | null,
  month?: number | null,
  now?: Date
) {
  const latest = latestActualsMonthKey(periods, now);
  if (year && month && month >= 1 && month <= 12) {
    const wanted = year + "-" + pad2(month);
    if (latest && wanted > latest) return latest;
    return wanted;
  }
  return latest;
}

function laterMonthKey(a: string, b: string) {
  if (!a) return b;
  if (!b) return a;
  return a > b ? a : b;
}

/** Next calendar YYYY-MM after `key`. */
export function nextCalendarMonthKey(key: string) {
  if (!key || key.length < 7) return "";
  const year = parseInt(key.slice(0, 4), 10);
  const month = parseInt(key.slice(5, 7), 10);
  if (!year || month < 1 || month > 12) return "";
  if (month === 12) return year + 1 + "-01";
  return year + "-" + pad2(month + 1);
}

/** Calendar months strictly after as-of, through `throughKey` inclusive. */
export function monthKeysAfter(asOfKey: string, throughKey: string) {
  const out: string[] = [];
  if (!asOfKey || !throughKey || throughKey <= asOfKey) return out;
  let key = nextCalendarMonthKey(asOfKey);
  while (key && key <= throughKey) {
    out.push(key);
    key = nextCalendarMonthKey(key);
    if (out.length > 36) break;
  }
  return out;
}

/**
 * Actual = through as-of. Future = every period strictly after as-of,
 * including the current calendar month when books lag.
 * `capKey` is ignored for classification (kept so existing callers compile).
 */
export function glMonthKind(month: string, asOfKey: string, capKey?: string): GlMonthKind {
  void capKey;
  if (!asOfKey || month > asOfKey) return "future";
  return "actual";
}

/**
 * Actual = through as-of. Future = every period strictly after as-of.
 * Months between as-of and the current calendar cap (or the last known key)
 * are filled in so they stay labeled and charted as Budget / Future.
 */
export function splitGlMonthKeys(keys: string[], asOfKey: string, capKey?: string) {
  const seen: Record<string, boolean> = {};
  const sorted: string[] = [];
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (!key || seen[key]) continue;
    seen[key] = true;
    sorted.push(key);
  }
  sorted.sort();
  const last = sorted.length ? sorted[sorted.length - 1] : "";
  const through = laterMonthKey(last, capKey || "");
  const filled = monthKeysAfter(asOfKey, through);
  for (let i = 0; i < filled.length; i++) {
    if (seen[filled[i]]) continue;
    seen[filled[i]] = true;
    sorted.push(filled[i]);
  }
  sorted.sort();
  const actual: string[] = [];
  const future: string[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const key = sorted[i];
    if (!asOfKey || key > asOfKey) future.push(key);
    else actual.push(key);
  }
  return { actual: actual, future: future };
}

export function budgetFutureMonthLabels(keys: string[]) {
  return keys.map(function (key) {
    return monthLabel(key + "-01");
  });
}

/** Overview / Ask Mike note: lists every Budget / Future month after as-of. */
export function budgetFutureNote(keys: string[]) {
  const labels = budgetFutureMonthLabels(keys);
  if (!labels.length) return "";
  return labels.join(", ") + " labeled Budget / Future — not in actual KPIs, YTD, or variance.";
}

/** Fair YTD vs LYTD: current year through as-of, prior year through the same month. */
export function includeInActualYearTotals(monthKeyValue: string, asOfKey: string) {
  if (!monthKeyValue || !asOfKey) return false;
  if (monthKeyValue > asOfKey) return false;
  const asOfYear = parseInt(asOfKey.slice(0, 4), 10);
  const asOfMonth = asOfKey.slice(5, 7);
  const year = parseInt(monthKeyValue.slice(0, 4), 10);
  const month = monthKeyValue.slice(5, 7);
  if (!asOfYear || !year) return monthKeyValue <= asOfKey;
  if (year === asOfYear) return monthKeyValue <= asOfKey;
  if (year === asOfYear - 1) return month <= asOfMonth;
  return true;
}

/**
 * Fiscal period 1-12 of `year` with IS actuals whose calendar close is not in the future.
 * Same rule as latestActualsMonthKey, for P&L / BS as-of when month is not explicit.
 */
export function latestActualsFiscalPeriod(periods: GlPeriod[], year: number, now?: Date) {
  const cap = currentCalendarMonthKey(now);
  const activity: Record<number, number> = {};
  let latest = 0;
  for (let i = 0; i < periods.length; i++) {
    const row = periods[i];
    const y = fiscalYearOf(row);
    if (y !== year) continue;
    const key = monthKey(row.endDate);
    if (key && key > cap) continue;
    if (row.period > latest) latest = row.period;
    if (!periodIsActual(row)) continue;
    activity[row.period] = (activity[row.period] || 0) + Math.abs(row.amount || 0);
  }
  for (let p = 12; p >= 1; p--) {
    if ((activity[p] || 0) > GL_ACTUALS_EPS) return p;
  }
  return latest || 0;
}

function fiscalYearOf(row: GlPeriod) {
  const fy = fiscalYearNum(row.fiscalYear);
  if (fy) return fy;
  if (row.endDate && row.endDate.length >= 4) return parseInt(row.endDate.slice(0, 4), 10) || 0;
  return 0;
}
