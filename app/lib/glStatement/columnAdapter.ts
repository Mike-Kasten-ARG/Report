/**
 * Column adapter for statement UI + saved layouts.
 *
 * Coder 2 draft #285 extends STATEMENT_MONEY_COLUMNS with CM/YTD/PY/budget
 * and $/%% (fmtAcct / fmtPct). Import path is still stabilizing until they
 * stack on #287. Until that ping, consume Coder 1's
 * FINANCIAL_REPORT_COLUMNS / finishReportValues from
 * `app/lib/financial-reporting`.
 *
 * Do not fork variance math or invent budget columns here.
 */

export {
  CASH_FLOW_REPORT_COLUMNS,
  FINANCIAL_REPORT_COLUMN_IDS,
  FINANCIAL_REPORT_COLUMNS,
  finishReportValues,
  formatReportValue,
} from "../financial-reporting";
