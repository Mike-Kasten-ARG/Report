/**
 * Period adapter for statement columns + variance. This lane does not own
 * period selector UI or core period fetch.
 *
 * Coder 1 foundation (still running — do not stack until Ready):
 *   agent  bc-43e35771
 *   branch cursor/financial-reporting-period-e220
 *   draft  https://github.com/MCubed-BI/WebAppData/pull/287
 *   import app/lib/financial-reporting
 *     parseReportingPeriodQuery
 *     catalogReportingPeriods
 *     resolveReportingPeriod
 *     type ReportingPeriod
 *
 * TODO(coder-1): when #287 is Ready, rebase this branch onto it and replace
 * `statementAsOfForColumns` with resolveReportingPeriod(catalog, query).
 * Do not copy period.ts math. Do not add FinancialPeriodSelector.
 */

import type { GlPeriod } from "./glLib";
import { resolveStatementAsOf, type StatementAsOf } from "./glStatement";

/** Published Coder 1 barrel. Swap the shim to this path after #287 is Ready. */
export const CODER_1_PERIOD_IMPORT = "app/lib/financial-reporting";
export const CODER_1_PERIOD_PR = "https://github.com/MCubed-BI/WebAppData/pull/287";

/**
 * As-of fiscal year/period for column + budget rollup only.
 * Temporary shim: existing main `resolveStatementAsOf`. Not a second period system.
 */
export function statementAsOfForColumns(
  periods: GlPeriod[],
  year: number | null,
  month: number | null
): StatementAsOf {
  return resolveStatementAsOf(periods, year, month);
}
