/**
 * Financial reporting package — period foundation (Coder 1).
 *
 * Barrel import (Coder 2 #285 shims — keep these exact names):
 *
 *   import {
 *     parseReportingPeriodQuery,
 *     catalogReportingPeriods,
 *     resolveReportingPeriod,
 *     type ReportingPeriod,
 *   } from "app/lib/financial-reporting";
 *
 * Also valid: "@/app/lib/financial-reporting" or relative "../../lib/financial-reporting".
 * Do not import ./period ./columns ./types directly.
 *
 * Coder 2 (columns + variance):
 *   FINANCIAL_REPORT_COLUMNS, FINANCIAL_REPORT_COLUMN_IDS,
 *   finishReportValues, FinancialReportValues, FinancialReportColumnId
 *
 * Coders 3–4 (UI / layouts, consolidated vs branch):
 *   ReportingPeriod, FinancialReportLine, FinancialReportStatement,
 *   FinancialReportScope, parseFinancialReportScope,
 *   FinancialPeriodSelector from "app/components/FinancialPeriodSelector"
 *
 * PDF (Coder 5 or layout export):
 *   pdfColumnsFor, lineToPdfRow, statementToPdfRows,
 *   FinancialReportPdfRow, formatReportValue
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
  FinancialReportPdfCell,
  FinancialReportPdfRow,
  FinancialReportScope,
  FinancialReportScopeKind,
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
  consolidatedReportScope,
  emptyReportingPeriodQuery,
  fiscalPeriodOptions,
  fiscalYearOptions,
  padPeriod,
  parseCalendarKey,
  parseFinancialReportScope,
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
  FINANCIAL_REPORT_COLUMN_IDS,
  FINANCIAL_REPORT_COLUMNS,
  cashFlowToReport,
  emptyReportValues,
  finishReportValues,
  formatReportValue,
  lineToPdfRow,
  packageHeadlines,
  pdfColumnsFor,
  statementToPdfRows,
  statementToReport,
} from "./columns";

export { emptyFinancialReportingPackage, loadFinancialReportingPackage, loadGlPeriodsForReporting } from "./load";
