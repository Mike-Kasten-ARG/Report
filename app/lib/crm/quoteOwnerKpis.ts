/**
 * Quote KPI counts that use the same owner chip semantics as the converted list.
 * Warehouse quotes typically have no salesman — owner H / Ct / Sb is cust_num ∈ assignedNums.
 * No owner chip → company-wide totals (today’s unfiltered book).
 */

import { parseOwnerFilterParam, quoteMatchesOwnerFilter } from "./ownerFilters";
import { buildQuoteConversionIntel, emptyWarehouseQuoteSummary } from "./quoteConversion";
import { deriveQuoteStatus, type CrmWarehouseQuoteSummary } from "./quoteTruthModel";

export type QuoteOwnerKpiRow = {
  status?: string | null;
  converted?: boolean | null;
  allStatus?: string | null;
  expDate?: string | null;
  validUntil?: string | null;
  amount?: number | null;
  dollars?: { ordVal?: number | null } | null;
  salesman?: unknown;
  custNum?: unknown;
  daysToConvert?: number | null;
  soAmount?: number | null;
};

export function isCompanyWideQuoteOwner(owner?: string | null): boolean {
  return !parseOwnerFilterParam(owner);
}

export function quotesForOwnerKpis<T extends QuoteOwnerKpiRow>(
  quotes: T[],
  owner?: string | null,
  assignedNums?: string[] | null
): T[] {
  const rows = Array.isArray(quotes) ? quotes : [];
  const out: T[] = [];
  for (let i = 0; i < rows.length; i++) {
    if (quoteMatchesOwnerFilter(rows[i], owner, assignedNums)) out.push(rows[i]);
  }
  return out;
}

function quoteKpiStatus(row: QuoteOwnerKpiRow): "open" | "expired" | "converted" {
  if (row.converted === true) return "converted";
  const status = String(row.status == null ? "" : row.status).trim().toLowerCase();
  if (status === "converted" || status === "expired" || status === "open") return status;
  return deriveQuoteStatus({
    converted: row.converted,
    allStatus: row.allStatus,
    expDate: row.expDate || row.validUntil,
  });
}

function quoteKpiAmount(row: QuoteOwnerKpiRow): number {
  if (row.amount != null && Number.isFinite(row.amount)) return row.amount;
  const ordVal = row.dollars && row.dollars.ordVal;
  return ordVal != null && Number.isFinite(ordVal) ? ordVal : 0;
}

/** Converted + total quote KPIs for the selected owner. Same rows as the converted list. */
export function summarizeQuotesForOwner(opts: {
  quotes: QuoteOwnerKpiRow[];
  owner?: string | null;
  assignedNums?: string[] | null;
}): CrmWarehouseQuoteSummary {
  const rows = quotesForOwnerKpis(opts.quotes, opts.owner, opts.assignedNums);
  if (!rows.length) {
    return emptyWarehouseQuoteSummary();
  }
  let open = 0;
  let expired = 0;
  let converted = 0;
  let openAmount = 0;
  let expiredAmount = 0;
  let convertedQuoteAmount = 0;
  let convertedSoAmount = 0;
  let convertedWithSo = 0;
  let convertedQuoteAmountWithSo = 0;
  const days: number[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const status = quoteKpiStatus(row);
    const amount = quoteKpiAmount(row);
    if (status === "open") {
      open += 1;
      openAmount += amount;
    } else if (status === "expired") {
      expired += 1;
      expiredAmount += amount;
    } else {
      converted += 1;
      convertedQuoteAmount += amount;
      if (row.soAmount != null && Number.isFinite(row.soAmount)) {
        convertedWithSo += 1;
        convertedSoAmount += row.soAmount;
        convertedQuoteAmountWithSo += amount;
      }
      if (row.daysToConvert != null && Number.isFinite(row.daysToConvert)) {
        days.push(row.daysToConvert);
      }
    }
  }
  days.sort(function (a, b) {
    return a - b;
  });
  const mid = Math.floor(days.length / 2);
  const median = !days.length ? null : days.length % 2 ? days[mid] : (days[mid - 1] + days[mid]) / 2;
  let daySum = 0;
  for (let i = 0; i < days.length; i++) daySum += days[i];
  return {
    total: rows.length,
    open: open,
    expired: expired,
    converted: converted,
    openAmount: openAmount,
    conversion: buildQuoteConversionIntel({
      total: rows.length,
      open: open,
      expired: expired,
      converted: converted,
      convertedQuoteAmount: convertedQuoteAmount,
      expiredAmount: expiredAmount,
      convertedSoAmount: convertedSoAmount,
      convertedWithSo: convertedWithSo,
      convertedWithoutSo: Math.max(0, converted - convertedWithSo),
      convertedQuoteAmountWithSo: convertedQuoteAmountWithSo,
      medianDaysToConvert: median,
      avgDaysToConvert: days.length ? daySum / days.length : null,
      datedConversions: days.length,
      undatedConversions: Math.max(0, converted - days.length),
    }),
  };
}
