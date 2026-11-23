/**
 * P&L column-layout option. The default "standard" view
 * (Actual / YTD / Prior / variances) stays unchanged.
 * "trailing" is Month / YTD / Prior YTD / Last 12 months.
 * Budget / Var $ / Var % are a separate With budgets / Without budgets toggle.
 */

import type { StatementKind, StatementMoneyColumn } from "./glStatement";

export const PL_COLUMN_LAYOUT_STANDARD = "standard";
export const PL_COLUMN_LAYOUT_TRAILING = "trailing";

export type PlColumnLayoutId = "standard" | "trailing";

/** Query `budgets=1` / `budgets=0` on the P&L. */
export type PlBudgetMode = "with" | "without";

export type FiscalSlot = {
  year: number;
  period: number;
};

export type ActivityMonth = {
  period: number;
  year: number;
  endDate: string;
  amount: number;
  endBal: number;
};

export const PL_TRAILING_COLUMNS: StatementMoneyColumn[] = [
  { id: "current", key: "current", label: "Month", pdfLabel: "Month", format: "money" },
  { id: "ytd", key: "ytd", label: "YTD", pdfLabel: "YTD", format: "money" },
  { id: "priorYear", key: "priorYear", label: "Prior YTD", pdfLabel: "Prior YTD", format: "money" },
  { id: "last12", key: "last12", label: "Last 12 months", pdfLabel: "Last 12 months", format: "money" },
];

export function parsePlColumnLayout(value: unknown): PlColumnLayoutId {
  const t = String(value || "")
    .trim()
    .toLowerCase();
  if (t === "trailing" || t === "trailing12" || t === "month-ytd" || t === "l12" || t === "last12") {
    return "trailing";
  }
  return "standard";
}

export function isPlTrailingLayout(kind: StatementKind | undefined, layout?: PlColumnLayoutId | string | null) {
  return kind === "pl" && parsePlColumnLayout(layout) === "trailing";
}

export function isStatementBudgetColumnKey(key: string) {
  return key === "budget" || key === "vsBudget" || key === "vsBudgetPct";
}

/** Parse ?budgets=. Null means the caller should apply the layout default. */
export function parsePlShowBudgets(value: unknown): boolean | null {
  const t = String(value == null ? "" : value)
    .trim()
    .toLowerCase();
  if (!t) return null;
  if (t === "0" || t === "false" || t === "no" || t === "off" || t === "without" || t === "hide") {
    return false;
  }
  if (t === "1" || t === "true" || t === "yes" || t === "on" || t === "with" || t === "show") {
    return true;
  }
  return null;
}

/**
 * Standard P&L and Balance Sheet keep budget columns unless ?budgets=0.
 * Trailing P&L stays without them unless ?budgets=1 (existing column set).
 */
export function resolvePlShowBudgets(opts?: {
  kind?: StatementKind | string | null;
  columnLayout?: PlColumnLayoutId | string | null;
  showBudgets?: boolean | null;
  budgetsParam?: unknown;
}): boolean {
  if (opts && typeof opts.showBudgets === "boolean") return opts.showBudgets;
  const parsed = parsePlShowBudgets(opts ? opts.budgetsParam : null);
  if (parsed != null) return parsed;
  return !isPlTrailingLayout(opts && String(opts.kind || "") === "pl" ? "pl" : undefined, opts ? opts.columnLayout : null);
}

/** 12 fiscal periods ending at (year, period), crossing the FY boundary. */
export function last12FiscalSlots(year: number, period: number): FiscalSlot[] {
  const y0 = Number(year) || 0;
  let p = Number(period) || 0;
  if (y0 < 1 || p < 1) return [];
  if (p > 12) p = 12;
  const slots: FiscalSlot[] = [];
  let y = y0;
  let cur = p;
  for (let i = 0; i < 12; i++) {
    slots.unshift({ year: y, period: cur });
    cur -= 1;
    if (cur < 1) {
      cur = 12;
      y -= 1;
    }
  }
  return slots;
}

export function ytdFiscalSlots(year: number, period: number): FiscalSlot[] {
  const slots: FiscalSlot[] = [];
  const pMax = Math.min(12, Math.max(0, Number(period) || 0));
  for (let p = 1; p <= pMax; p++) slots.push({ year: year, period: p });
  return slots;
}

export function fiscalSlotKey(year: number, period: number) {
  return year + "-" + period;
}

export function periodInSlots(year: number, period: number, slots: FiscalSlot[]) {
  for (let i = 0; i < slots.length; i++) {
    if (slots[i].year === year && slots[i].period === period) return true;
  }
  return false;
}

/** Date range for a drillable money column. Null = do not filter (standard variances). */
export function columnFiscalSlots(
  col: string,
  asOf: { year: number; period: number }
): FiscalSlot[] | null {
  const key = String(col || "").trim();
  if (key === "current") return [{ year: asOf.year, period: asOf.period }];
  if (key === "ytd") return ytdFiscalSlots(asOf.year, asOf.period);
  if (key === "priorYear") return ytdFiscalSlots(asOf.year - 1, asOf.period);
  if (key === "last12") return last12FiscalSlots(asOf.year, asOf.period);
  return null;
}

export function filterMonthsBySlots<T extends { year: number; period: number }>(
  months: T[],
  slots: FiscalSlot[] | null
): T[] {
  if (!slots) return months;
  const out: T[] = [];
  for (let i = 0; i < months.length; i++) {
    if (periodInSlots(months[i].year, months[i].period, slots)) out.push(months[i]);
  }
  return out;
}

/**
 * Trailing-layout drills show only the column's fiscal range.
 * Standard layout ignores &col= and keeps the existing unfiltered monthly table.
 */
export function filterDrillMonths<T extends { year: number; period: number }>(
  months: T[],
  opts: {
    kind?: StatementKind;
    columnLayout?: PlColumnLayoutId | string | null;
    col?: string | null;
    asOf?: { year: number; period: number } | null;
  }
): T[] {
  if (!isPlTrailingLayout(opts.kind, opts.columnLayout) || !opts.asOf) return months;
  return filterMonthsBySlots(months, columnFiscalSlots(String(opts.col || ""), opts.asOf));
}

export function missingSlotAmount(): number {
  return 0;
}

/** Prior-year slots used by Prior YTD and Last 12 months. */
export function neededPriorFiscalSlots(asOf: { year: number; period: number }): FiscalSlot[] {
  const slots: FiscalSlot[] = [];
  const seen: Record<string, boolean> = {};
  function add(list: FiscalSlot[]) {
    for (let i = 0; i < list.length; i++) {
      const slot = list[i];
      if (slot.year !== asOf.year - 1) continue;
      const key = fiscalSlotKey(slot.year, slot.period);
      if (seen[key]) continue;
      seen[key] = true;
      slots.push(slot);
    }
  }
  add(ytdFiscalSlots(asOf.year - 1, asOf.period));
  add(last12FiscalSlots(asOf.year, asOf.period));
  return slots;
}

export function missingPriorFiscalSlots(
  present: FiscalSlot[],
  asOf: { year: number; period: number }
): FiscalSlot[] {
  const have: Record<string, boolean> = {};
  for (let i = 0; i < present.length; i++) {
    have[fiscalSlotKey(present[i].year, present[i].period)] = true;
  }
  const needed = neededPriorFiscalSlots(asOf);
  const missing: FiscalSlot[] = [];
  for (let i = 0; i < needed.length; i++) {
    if (!have[fiscalSlotKey(needed[i].year, needed[i].period)]) missing.push(needed[i]);
  }
  return missing;
}

function padPeriod(n: number) {
  return "P" + String(n).padStart(2, "0");
}

function formatPeriodRanges(periods: number[]): string {
  if (!periods.length) return "";
  const bits: string[] = [];
  let start = periods[0];
  let end = periods[0];
  for (let i = 1; i < periods.length; i++) {
    if (periods[i] === end + 1) {
      end = periods[i];
      continue;
    }
    bits.push(start === end ? padPeriod(start) : padPeriod(start) + "–" + padPeriod(end));
    start = periods[i];
    end = periods[i];
  }
  bits.push(start === end ? padPeriod(start) : padPeriod(start) + "–" + padPeriod(end));
  return bits.join(", ");
}

/** Visible copy when prior-year slots the trailing columns need are absent. */
export function missingPriorBanner(slots: FiscalSlot[]): string | null {
  if (!slots.length) return null;
  const byYear: Record<number, number[]> = {};
  const years: number[] = [];
  for (let i = 0; i < slots.length; i++) {
    const year = slots[i].year;
    if (!byYear[year]) {
      byYear[year] = [];
      years.push(year);
    }
    byYear[year].push(slots[i].period);
  }
  years.sort(function (a, b) {
    return a - b;
  });
  const parts: string[] = [];
  for (let i = 0; i < years.length; i++) {
    const periods = byYear[years[i]].slice().sort(function (a, b) {
      return a - b;
    });
    parts.push("FY " + years[i] + " " + formatPeriodRanges(periods));
  }
  return (
    "Prior-year periods are missing (" +
    parts.join("; ") +
    "). Prior YTD and Last 12 months treat those periods as $0."
  );
}

/**
 * The missing-prior banner is P&L trailing only.
 * Balance Sheet and Cash Flow never show it, and the default layout stays quiet.
 */
export function shouldShowMissingPriorBanner(opts: {
  kind?: string | null;
  columnLayout?: PlColumnLayoutId | string | null;
  banner?: string | null;
}): boolean {
  return (
    String(opts.kind || "") === "pl" &&
    parsePlColumnLayout(opts.columnLayout) === "trailing" &&
    !!String(opts.banner || "").trim()
  );
}
