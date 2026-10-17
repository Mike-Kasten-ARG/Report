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
import { fiscalYearNum, monthKey, type GlPeriod } from "./glLib";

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

export function glMonthKind(month: string, asOfKey: string, capKey?: string): GlMonthKind {
  const cap = capKey || asOfKey;
  if (!asOfKey) return "future";
  if (month > cap) return "future";
  return "actual";
}

/** Actual = through as-of. Future = after the current calendar cap. In-between empty months are dropped. */
export function splitGlMonthKeys(keys: string[], asOfKey: string, capKey?: string) {
  const cap = capKey || asOfKey;
  const actual: string[] = [];
  const future: string[] = [];
  const sorted = keys.slice().sort();
  for (let i = 0; i < sorted.length; i++) {
    const key = sorted[i];
    if (key > cap) future.push(key);
    else if (key <= asOfKey) actual.push(key);
  }
  return { actual: actual, future: future };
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
