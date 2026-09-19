/**
 * Financial reporting package — period foundation (Coder 1).
 *
 * Import surface for Coders 2–5 (P&L, balance sheet, cash flow, PDF):
 *
 *   import {
 *     FINANCIAL_REPORT_COLUMNS,
 *     CASH_FLOW_REPORT_COLUMNS,
 *     pdfColumnsFor,
 *     formatReportValue,
 *     statementToReport,
 *     cashFlowToReport,
 *     loadFinancialReportingPackage,
 *     parseReportingPeriodQuery,
 *     resolveReportingPeriod,
 *     type FinancialReportingPackage,
 *     type FinancialReportStatement,
 *     type CashFlowReportStatement,
 *     type ReportingPeriod,
 *   } from "../../lib/financial-reporting";
 *
 * - Coder 2 (P&L): `statements.pl` + `FINANCIAL_REPORT_COLUMNS`
 * - Coder 3 (Balance sheet): `statements.bs` + same columns
 * - Coder 4 (Cash flow): `statements.cf` + `CASH_FLOW_REPORT_COLUMNS`;
 *   use `period.calendarYear` / `calendarMonth` (cash-flow API is calendar-keyed)
 * - Coder 5 (PDF): `pdfColumnsFor(kind)`, `FinancialReportLine`, `formatReportValue`
 *
 * BI only. SELECT via existing `loadGlPeriods` — do not ALTER NTE_*.
 */

export type {
  CashFlowReportColumnId,
  CashFlowReportLine,
  CashFlowReportStatement,
  CashFlowReportValues,
  FinancialReportColumn,
  FinancialReportColumnId,
  FinancialReportingHeadline,
  FinancialReportKind,
  FinancialReportLine,
  FinancialReportLineKind,
  FinancialReportStatement,
  FinancialReportValueFormat,
  FinancialReportValues,
  FinancialReportingPackage,
  ReportingPeriod,
  ReportingPeriodOption,
  ReportingPeriodQuery,
} from "./types";

export {
  applyReportingPeriodParams,
  calendarMonthKey,
  calendarMonthOptions,
  catalogReportingPeriods,
  emptyReportingPeriodQuery,
  fiscalPeriodOptions,
  fiscalYearOptions,
  padPeriod,
  parseCalendarKey,
  parsePeriodKey,
  parsePeriodParam,
  parseReportingPeriodQuery,
  parseYearParam,
  periodFromGlRow,
  reportingPeriodKey,
  reportingPeriodToSearch,
  resolveReportingPeriod,
} from "./period";

export {
  CASH_FLOW_REPORT_COLUMNS,
  FINANCIAL_REPORT_COLUMNS,
  cashFlowToReport,
  emptyReportValues,
  formatReportValue,
  packageHeadlines,
  pdfColumnsFor,
  statementToReport,
} from "./columns";

export { emptyFinancialReportingPackage, loadFinancialReportingPackage, loadGlPeriodsForReporting } from "./load";
