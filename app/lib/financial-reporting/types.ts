/**
 * Shared contracts for the Ask Mike BI financial reporting package.
 *
 * Single import path: `app/lib/financial-reporting` (barrel).
 * Coder 2: columns + variance. Coders 3–4: UI/layouts + consolidated/branch scope.
 * Do not ALTER NTE_* — period numbers come from existing GL helpers (`loadGlPeriods`).
 */

/** P&L, balance sheet, and cash flow pages in the reporting package. */
export type FinancialReportKind = "pl" | "bs" | "cf";

/** Money / percent columns on P&L and balance sheet (and PDF pages). */
export type FinancialReportColumnId = "current" | "ytd" | "priorYear" | "variance" | "variancePct";

/** Cash-flow columns (indirect statement). Distinct from P&L/BS current/YTD. */
export type CashFlowReportColumnId = "amount" | "priorYear" | "variance";

export type FinancialReportValueFormat = "money" | "pct" | "text";

export type FinancialReportColumn<Id extends string = string> = {
  id: Id;
  label: string;
  format: FinancialReportValueFormat;
  /** Suggested PDF column width in points (letter portrait content ~540). */
  pdfWidth: number;
  pdfAlign: "left" | "right";
};

export type FinancialReportLineKind = "header" | "line" | "subtotal" | "total" | "spacer";

/** One resolved reporting month: calendar close + fiscal year/period from nte_glb. */
export type ReportingPeriod = {
  /** Canonical id, e.g. `fy2026-p03`. Stable for PDF filenames and deep links. */
  key: string;
  fiscalYear: number;
  fiscalPeriod: number;
  /** Calendar year of the period-end date (may differ from fiscalYear). */
  calendarYear: number;
  calendarMonth: number;
  /** `YYYY-MM` of the period-end date. */
  calendarKey: string;
  endDate: string;
  /** Calendar label, e.g. `Mar 2026`. */
  label: string;
  /** Fiscal label, e.g. `FY 2026 P03`. */
  fiscalLabel: string;
};

/** URL / API selection. Sidebar `year`/`month` are fiscal; `cal` is calendar `YYYY-MM`. */
export type ReportingPeriodQuery = {
  periodKey: string;
  calendarKey: string;
  fiscalYear: number | null;
  fiscalPeriod: number | null;
};

export type ReportingPeriodOption = {
  value: string;
  label: string;
};

/** Layout scope for Coders 3–4. Period numbers stay company-level (GL has no branch cut). */
export type FinancialReportScopeKind = "consolidated" | "branch";

export type FinancialReportScope = {
  kind: FinancialReportScopeKind;
  /** Empty when consolidated. Sidebar `branch` when kind is `branch`. */
  branch: string;
};

export type FinancialReportValues = {
  current: number;
  ytd: number;
  priorYear: number;
  variance: number;
  variancePct: number | null;
};

export type FinancialReportLine = {
  id: string;
  label: string;
  kind: FinancialReportLineKind;
  sectionId: string;
  indent: number;
  values: FinancialReportValues;
};

/** One PDF/table cell after formatReportValue. Coder 5 can print `text` as-is. */
export type FinancialReportPdfCell = {
  key: string;
  text: string;
  align: "left" | "right";
};

/** PDF-ready row: label + money/pct cells in FINANCIAL_REPORT_COLUMNS order. */
export type FinancialReportPdfRow = {
  id: string;
  kind: FinancialReportLineKind;
  indent: number;
  bold: boolean;
  cells: FinancialReportPdfCell[];
};

export type FinancialReportStatement = {
  kind: FinancialReportKind;
  title: string;
  layoutName: string;
  savedLayout: boolean;
  period: ReportingPeriod;
  /** Columns other report/PDF pages should render in this order. */
  columns: FinancialReportColumn<FinancialReportColumnId>[];
  lines: FinancialReportLine[];
  recon?: { status: string; label: string; note: string };
};

export type CashFlowReportValues = {
  amount: number;
  priorYear: number | null;
  variance: number | null;
};

export type CashFlowReportLine = {
  id: string;
  label: string;
  kind: FinancialReportLineKind;
  sectionId: string;
  indent: number;
  values: CashFlowReportValues;
};

export type CashFlowReportStatement = {
  kind: "cf";
  title: string;
  period: ReportingPeriod;
  columns: FinancialReportColumn<CashFlowReportColumnId>[];
  lines: CashFlowReportLine[];
  ties: boolean;
  tieDiff: number;
  beginCash: number;
  endCash: number;
  netChange: number;
  periodActivity?: number;
  impliedEndCash?: number;
  recon?: { status: string; label: string; note: string };
};

export type FinancialReportingHeadline = {
  id: string;
  label: string;
  statement: FinancialReportKind;
  value: number;
  format: FinancialReportValueFormat;
};

/**
 * Package payload other coders consume for report columns + PDF.
 * `pl` / `bs` share FINANCIAL_REPORT_COLUMNS; `cf` uses CASH_FLOW_REPORT_COLUMNS.
 */
export type FinancialReportingPackage = {
  period: ReportingPeriod | null;
  scope: FinancialReportScope;
  catalog: ReportingPeriod[];
  columns: FinancialReportColumn<FinancialReportColumnId>[];
  cashFlowColumns: FinancialReportColumn<CashFlowReportColumnId>[];
  headlines: FinancialReportingHeadline[];
  statements: {
    pl: FinancialReportStatement | null;
    bs: FinancialReportStatement | null;
    cf: CashFlowReportStatement | null;
  };
};
