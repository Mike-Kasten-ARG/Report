/**
 * Quote → order conversion intelligence.
 * Warehouse truth only: nte_quotes_h + nte_quotes_converted + nte_so_h.
 * Expired is the warehouse stand-in for lost (no Inform "lost" letter).
 * Rates and days are null when the denominator or dates are missing — never a silent 0.
 */

import { parseAmount } from "./opportunityModel";
import { daysBetweenInformDates } from "./quoteTruthModel";
import type { CrmQuoteConversionIntel, CrmWarehouseQuoteSummary } from "./quoteTruthModel";

export { daysBetweenInformDates };

export type { CrmQuoteConversionIntel };

export function emptyQuoteConversionIntel(): CrmQuoteConversionIntel {
  return {
    convertedCount: 0,
    expiredCount: 0,
    openCount: 0,
    totalCount: 0,
    conversionRatePct: null,
    closedWinRatePct: null,
    medianDaysToConvert: null,
    avgDaysToConvert: null,
    datedConversions: 0,
    undatedConversions: 0,
    convertedQuoteAmount: null,
    expiredAmount: null,
    convertedSoAmount: null,
    convertedWithSo: 0,
    convertedWithoutSo: 0,
    convertedQuoteAmountWithSo: null,
  };
}

export function emptyWarehouseQuoteSummary(): CrmWarehouseQuoteSummary {
  return {
    total: 0,
    open: 0,
    expired: 0,
    converted: 0,
    openAmount: 0,
    conversion: emptyQuoteConversionIntel(),
  };
}

/** Converted ÷ total. Null when the book is empty. 0% is real when quotes exist and none converted. */
export function conversionRatePct(converted: number, total: number): number | null {
  if (!total || !Number.isFinite(total) || !Number.isFinite(converted)) return null;
  return roundPct((converted / total) * 100);
}

/** Converted ÷ (converted + expired). Null when nothing has closed. */
export function closedWinRatePct(converted: number, expired: number): number | null {
  const closed = (Number(converted) || 0) + (Number(expired) || 0);
  if (!closed) return null;
  return conversionRatePct(converted, closed);
}

export function medianNumber(values: number[]): number | null {
  const clean: number[] = [];
  for (let i = 0; i < values.length; i++) {
    const n = values[i];
    if (typeof n === "number" && Number.isFinite(n)) clean.push(n);
  }
  if (!clean.length) return null;
  clean.sort(function (a, b) {
    return a - b;
  });
  const mid = Math.floor(clean.length / 2);
  if (clean.length % 2) return clean[mid];
  return (clean[mid - 1] + clean[mid]) / 2;
}

export function averageNumber(values: number[]): number | null {
  const clean: number[] = [];
  for (let i = 0; i < values.length; i++) {
    const n = values[i];
    if (typeof n === "number" && Number.isFinite(n)) clean.push(n);
  }
  if (!clean.length) return null;
  let sum = 0;
  for (let i = 0; i < clean.length; i++) sum += clean[i];
  return sum / clean.length;
}

export function formatConversionPct(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return value.toFixed(1) + "%";
}

export function formatDaysToConvert(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const rounded = Math.round(value * 10) / 10;
  if (rounded === 1) return "1 day";
  if (rounded % 1 === 0) return String(rounded) + " days";
  return rounded.toFixed(1) + " days";
}

export function conversionEmptyReason(intel: CrmQuoteConversionIntel | null | undefined): string {
  if (!intel || !intel.totalCount) {
    return "No warehouse quotes in this book. Conversion rate, days, and order $ stay blank until Inform quotes land.";
  }
  return "";
}

export function timeToConvertHint(intel: CrmQuoteConversionIntel | null | undefined): string {
  if (!intel || !intel.totalCount) return "No quotes in book.";
  if (!intel.convertedCount) return "No converted quotes yet — not 0 days.";
  if (!intel.datedConversions) {
    return (
      "No usable quote date + conversion date pairs" +
      (intel.undatedConversions ? " (" + intel.undatedConversions + " converted without dates)" : "") +
      "."
    );
  }
  const undated =
    intel.undatedConversions > 0 ? " · " + intel.undatedConversions + " missing dates skipped" : "";
  return (
    "Median of " +
    intel.datedConversions +
    (intel.datedConversions === 1 ? " dated conversion" : " dated conversions") +
    " (quote date → converted entry date)" +
    undated +
    "."
  );
}

export function orderValueHint(intel: CrmQuoteConversionIntel | null | undefined): string {
  if (!intel || !intel.totalCount) return "No quotes in book.";
  if (!intel.convertedCount) return "No converted quotes — actual order $ is unknown, not $0.";
  if (!intel.convertedWithSo) {
    return (
      "Sales-order dollars are missing for " +
      intel.convertedCount +
      (intel.convertedCount === 1 ? " converted quote" : " converted quotes") +
      ". Conversion still stands; order $ is not $0."
    );
  }
  const missing =
    intel.convertedWithoutSo > 0
      ? " · " + intel.convertedWithoutSo + " converted without an open sales order"
      : "";
  return (
    intel.convertedWithSo +
    (intel.convertedWithSo === 1 ? " booked SO" : " booked SOs") +
    " with order $ vs quote $" +
    missing +
    "."
  );
}

export function buildQuoteConversionIntel(input: {
  total?: number | null;
  open?: number | null;
  expired?: number | null;
  converted?: number | null;
  convertedQuoteAmount?: number | null;
  expiredAmount?: number | null;
  convertedSoAmount?: number | null;
  convertedWithSo?: number | null;
  convertedWithoutSo?: number | null;
  convertedQuoteAmountWithSo?: number | null;
  medianDaysToConvert?: number | null;
  avgDaysToConvert?: number | null;
  datedConversions?: number | null;
  undatedConversions?: number | null;
}): CrmQuoteConversionIntel {
  const total = whole(input.total);
  const open = whole(input.open);
  const expired = whole(input.expired);
  const converted = whole(input.converted);
  const dated = whole(input.datedConversions);
  const withSo = whole(input.convertedWithSo);
  const withoutSo =
    input.convertedWithoutSo == null ? Math.max(0, converted - withSo) : whole(input.convertedWithoutSo);
  const undated =
    input.undatedConversions == null ? Math.max(0, converted - dated) : whole(input.undatedConversions);
  return {
    convertedCount: converted,
    expiredCount: expired,
    openCount: open,
    totalCount: total,
    conversionRatePct: conversionRatePct(converted, total),
    closedWinRatePct: closedWinRatePct(converted, expired),
    medianDaysToConvert: dated ? finiteOrNull(input.medianDaysToConvert) : null,
    avgDaysToConvert: dated ? finiteOrNull(input.avgDaysToConvert) : null,
    datedConversions: dated,
    undatedConversions: undated,
    convertedQuoteAmount: converted ? amountOrZero(input.convertedQuoteAmount) : converted === 0 && total ? 0 : null,
    expiredAmount: expired ? amountOrZero(input.expiredAmount) : expired === 0 && total ? 0 : null,
    convertedSoAmount: withSo ? finiteOrNull(input.convertedSoAmount) : null,
    convertedWithSo: withSo,
    convertedWithoutSo: withoutSo,
    convertedQuoteAmountWithSo: withSo ? amountOrZero(input.convertedQuoteAmountWithSo) : null,
  };
}

export function mapQuoteConversion(value: unknown): CrmQuoteConversionIntel {
  const rec = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  return buildQuoteConversionIntel({
    total: finiteOrNull(rec.totalCount != null ? rec.totalCount : rec.total),
    open: finiteOrNull(rec.openCount != null ? rec.openCount : rec.open),
    expired: finiteOrNull(rec.expiredCount != null ? rec.expiredCount : rec.expired),
    converted: finiteOrNull(rec.convertedCount != null ? rec.convertedCount : rec.converted),
    convertedQuoteAmount: finiteOrNull(rec.convertedQuoteAmount),
    expiredAmount: finiteOrNull(rec.expiredAmount),
    convertedSoAmount: finiteOrNull(rec.convertedSoAmount),
    convertedWithSo: finiteOrNull(rec.convertedWithSo),
    convertedWithoutSo: finiteOrNull(rec.convertedWithoutSo),
    convertedQuoteAmountWithSo: finiteOrNull(rec.convertedQuoteAmountWithSo),
    medianDaysToConvert: finiteOrNull(rec.medianDaysToConvert),
    avgDaysToConvert: finiteOrNull(rec.avgDaysToConvert),
    datedConversions: finiteOrNull(rec.datedConversions),
    undatedConversions: finiteOrNull(rec.undatedConversions),
  });
}

export function compactQuoteConversionForAsk(intel: CrmQuoteConversionIntel | null | undefined): {
  total: number;
  open: number;
  expired: number;
  converted: number;
  conversionRatePct: number | null;
  closedWinRatePct: number | null;
  medianDaysToConvert: number | null;
  avgDaysToConvert: number | null;
  datedConversions: number;
  undatedConversions: number;
  convertedQuoteAmount: number | null;
  expiredAmount: number | null;
  convertedSoAmount: number | null;
  convertedWithSo: number;
  convertedWithoutSo: number;
  note: string;
} {
  const row = intel || emptyQuoteConversionIntel();
  const empty = conversionEmptyReason(row);
  const note = empty
    ? empty
    : [
        row.conversionRatePct == null
          ? "Conversion rate unknown."
          : row.convertedCount + " converted ÷ " + row.totalCount + " quotes (" + formatConversionPct(row.conversionRatePct) + ").",
        timeToConvertHint(row),
        orderValueHint(row),
        "Expired is warehouse lost — Inform has no lost letter. Opportunity Lost is a different number.",
      ].join(" ");
  return {
    total: row.totalCount,
    open: row.openCount,
    expired: row.expiredCount,
    converted: row.convertedCount,
    conversionRatePct: row.conversionRatePct,
    closedWinRatePct: row.closedWinRatePct,
    medianDaysToConvert: row.medianDaysToConvert,
    avgDaysToConvert: row.avgDaysToConvert,
    datedConversions: row.datedConversions,
    undatedConversions: row.undatedConversions,
    convertedQuoteAmount: row.convertedQuoteAmount,
    expiredAmount: row.expiredAmount,
    convertedSoAmount: row.convertedSoAmount,
    convertedWithSo: row.convertedWithSo,
    convertedWithoutSo: row.convertedWithoutSo,
    note: note,
  };
}

function whole(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.floor(n);
}

function finiteOrNull(value: unknown): number | null {
  const n = typeof value === "number" ? value : parseAmount(value);
  return n == null || !Number.isFinite(n) ? null : n;
}

function amountOrZero(value: unknown): number {
  const n = finiteOrNull(value);
  return n == null ? 0 : n;
}

function roundPct(value: number): number {
  return Math.round(value * 10) / 10;
}
