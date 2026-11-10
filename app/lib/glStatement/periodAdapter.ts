/**
 * Period adapter for statement UI + saved layouts.
 *
 * Coder 1 owns the period foundation. Import only from
 * `app/lib/financial-reporting` — do not parse year/month here and do not
 * add a second period selector or GL period loader.
 *
 * P&L / Balance Sheet use fiscalYear + fiscalPeriod.
 * Cash flow uses calendarYear + calendarMonth (same split as Coder 1 load).
 *
 * Coder 2 owns statement columns / variance. Consume via
 * `./columnAdapter` — do not fork CM/YTD/PY/budget math.
 *
 * Coder 5 owns the one-click P&L+BS+CF PDF package (`loadStatementPackage`).
 * That loader already applies this customer's active layouts.
 */

import {
  catalogReportingPeriods,
  loadGlPeriodsForReporting,
  parseReportingPeriodQuery,
  resolveReportingPeriod,
  type ReportingPeriod,
  type ReportingPeriodQuery,
} from "../financial-reporting";
import { periodsForCombinedView, type GlPeriod } from "../glLib";
import type { GlLoadScope } from "../glScope";

export type { ReportingPeriod, ReportingPeriodQuery };

export {
  catalogReportingPeriods,
  loadGlPeriodsForReporting,
  parseReportingPeriodQuery,
  resolveReportingPeriod,
};

export type ResolvedStatementPeriod = {
  query: ReportingPeriodQuery;
  catalog: ReportingPeriod[];
  period: ReportingPeriod | null;
  periods: GlPeriod[];
};

export function parseStatementPeriodQuery(request: Request): ReportingPeriodQuery {
  return parseReportingPeriodQuery(new URL(request.url).searchParams);
}

/** Fiscal year + period for P&L / Balance Sheet. */
export function statementFiscalAsOf(period: ReportingPeriod | null, query: ReportingPeriodQuery) {
  return {
    year: period ? period.fiscalYear : query.fiscalYear,
    month: period ? period.fiscalPeriod : query.fiscalPeriod,
  };
}

/** Calendar close for cash flow. */
export function statementCalendarAsOf(period: ReportingPeriod | null, query: ReportingPeriodQuery) {
  return {
    year: period ? period.calendarYear : query.fiscalYear,
    month: period ? period.calendarMonth : query.fiscalPeriod,
  };
}

let resolveStatementPeriodForTests:
  | ((request: Request, load: GlLoadScope) => Promise<ResolvedStatementPeriod>)
  | null = null;

export function setResolveStatementPeriodForTests(
  reader: ((request: Request, load: GlLoadScope) => Promise<ResolvedStatementPeriod>) | null
) {
  resolveStatementPeriodForTests = reader;
}

export async function resolveStatementPeriod(
  request: Request,
  load: GlLoadScope
): Promise<ResolvedStatementPeriod> {
  if (resolveStatementPeriodForTests) return resolveStatementPeriodForTests(request, load);
  const query = parseStatementPeriodQuery(request);
  const loaded = await loadGlPeriodsForReporting(load, query.fiscalYear);
  const periods = periodsForCombinedView(loaded.periods, load.mode);
  const catalog = catalogReportingPeriods(periods);
  const period = resolveReportingPeriod(catalog, query, { periods: periods });
  return {
    query: query,
    catalog: catalog,
    period: period,
    periods: periods,
  };
}
