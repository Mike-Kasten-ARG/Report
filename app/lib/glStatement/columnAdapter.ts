/**
 * Column adapter for statement UI + saved layouts.
 *
 * #285 STATEMENT_MONEY_COLUMNS + Phase 2 PL_ACTUAL_BUDGET_COLUMNS
 * (Actual / Budget / Var$ / Var%, fmtAcct / fmtPct) live on ../glStatement.
 * Coder 1 FINANCIAL_REPORT_COLUMNS / finishReportValues stay on
 * `app/lib/financial-reporting`. Do not fork variance math here.
 *
 * Annual → period allocation: `app/lib/glBudget/allocate`.
 */

export {
  CASH_FLOW_REPORT_COLUMNS,
  FINANCIAL_REPORT_COLUMN_IDS,
  FINANCIAL_REPORT_COLUMNS,
  finishReportValues,
  formatReportValue,
} from "../financial-reporting";
