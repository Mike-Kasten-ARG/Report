/**
 * Statement-column period resolve. Consumes Coder 1's published barrel.
 * Does not own FinancialPeriodSelector or loadFinancialReportingPackage.
 */

import {
  catalogReportingPeriods,
  parseReportingPeriodQuery,
  resolveReportingPeriod,
  type ReportingPeriod,
} from "app/lib/financial-reporting";
import type { GlPeriod } from "./glLib";
import type { StatementAsOf } from "./glStatement";

export const CODER_1_PERIOD_IMPORT = "app/lib/financial-reporting";

function asOfFromReporting(period: ReportingPeriod): StatementAsOf {
  return {
    year: period.fiscalYear,
    period: period.fiscalPeriod,
    label: period.fiscalLabel,
    explicit: true,
    availableYears: period.fiscalYear ? [period.fiscalYear] : [],
    availablePeriods: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  };
}

/**
 * Resolve the statement as-of from already-loaded GL rows + URL query.
 * catalogReportingPeriods → parseReportingPeriodQuery → resolveReportingPeriod.
 */
export function statementAsOfForColumns(periods: GlPeriod[], searchParams: URLSearchParams): StatementAsOf {
  const catalog = catalogReportingPeriods(periods);
  const query = parseReportingPeriodQuery(searchParams);
  const selected = resolveReportingPeriod(catalog, query, { periods: periods });
  if (selected) return asOfFromReporting(selected);
  return {
    year: query.fiscalYear || 0,
    period: query.fiscalPeriod || 12,
    label: "—",
    explicit: false,
    availableYears: query.fiscalYear ? [query.fiscalYear] : [],
    availablePeriods: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  };
}

export function reportingPeriodForColumns(
  periods: GlPeriod[],
  searchParams: URLSearchParams
): ReportingPeriod | null {
  return resolveReportingPeriod(catalogReportingPeriods(periods), parseReportingPeriodQuery(searchParams), {
    periods: periods,
  });
}
