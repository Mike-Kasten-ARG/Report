/**
 * Column defs + variance + PDF-ready rows.
 * Coder 2: FINANCIAL_REPORT_COLUMNS + finishReportValues.
 * Coders 3–4 / 5: lineToPdfRow / FinancialReportPdfRow.
 */

import type { BuiltStatement, StatementLineRow } from "../glStatement";
import type { CashFlowStatement, CfSection } from "../glCashFlow";
import { fmtAcct, fmtPct } from "../glFormat";
import type {
  CashFlowReportColumnId,
  CashFlowReportLine,
  CashFlowReportStatement,
  FinancialReportColumn,
  FinancialReportColumnId,
  FinancialReportKind,
  FinancialReportLine,
  FinancialReportPdfCell,
  FinancialReportPdfRow,
  FinancialReportStatement,
  FinancialReportValueFormat,
  FinancialReportValues,
  FinancialReportingHeadline,
  ReportingPeriod,
} from "./types";

export const FINANCIAL_REPORT_COLUMN_IDS: FinancialReportColumnId[] = [
  "current",
  "ytd",
  "priorYear",
  "variance",
  "variancePct",
];

export const FINANCIAL_REPORT_COLUMNS: FinancialReportColumn<FinancialReportColumnId>[] = [
  { id: "current", label: "Current period", format: "money", pdfWidth: 78, pdfAlign: "right" },
  { id: "ytd", label: "YTD", format: "money", pdfWidth: 78, pdfAlign: "right" },
  { id: "priorYear", label: "Prior year", format: "money", pdfWidth: 78, pdfAlign: "right" },
  { id: "variance", label: "Variance", format: "money", pdfWidth: 78, pdfAlign: "right" },
  { id: "variancePct", label: "Var %", format: "pct", pdfWidth: 54, pdfAlign: "right" },
];

export const CASH_FLOW_REPORT_COLUMNS: FinancialReportColumn<CashFlowReportColumnId>[] = [
  { id: "amount", label: "Amount", format: "money", pdfWidth: 90, pdfAlign: "right" },
  { id: "priorYear", label: "Prior year", format: "money", pdfWidth: 90, pdfAlign: "right" },
  { id: "variance", label: "Variance", format: "money", pdfWidth: 90, pdfAlign: "right" },
];

const LABEL_COL: FinancialReportColumn<"line"> = {
  id: "line",
  label: "Line",
  format: "text",
  pdfWidth: 174,
  pdfAlign: "left",
};

/** Full PDF column set including the line label. Coder 5 can map these 1:1. */
export function pdfColumnsFor(kind: FinancialReportKind): FinancialReportColumn[] {
  const cols: FinancialReportColumn[] = [LABEL_COL];
  const moneyCols: FinancialReportColumn[] = kind === "cf" ? CASH_FLOW_REPORT_COLUMNS : FINANCIAL_REPORT_COLUMNS;
  for (let i = 0; i < moneyCols.length; i++) cols.push(moneyCols[i]);
  return cols;
}

export function emptyReportValues(): FinancialReportValues {
  return { current: 0, ytd: 0, priorYear: 0, variance: 0, variancePct: null };
}

/** Current / YTD / prior year → variance + var %. Coder 2 should reuse this, not reinvent it. */
export function finishReportValues(current: number, ytd: number, priorYear: number): FinancialReportValues {
  const variance = ytd - priorYear;
  const variancePct = priorYear === 0 ? (ytd === 0 ? 0 : null) : variance / Math.abs(priorYear);
  return {
    current: current,
    ytd: ytd,
    priorYear: priorYear,
    variance: variance,
    variancePct: variancePct,
  };
}

export function formatReportValue(format: FinancialReportValueFormat, value: number | null | undefined) {
  if (value == null || !Number.isFinite(value)) return "—";
  if (format === "pct") return fmtPct(value);
  if (format === "text") return String(value);
  return fmtAcct(value);
}

function lineFromStatement(row: StatementLineRow): FinancialReportLine {
  return {
    id: row.id,
    label: row.label,
    kind: row.kind,
    sectionId: row.sectionId,
    indent: row.indent,
    values: finishReportValues(row.money.current, row.money.ytd, row.money.priorYear),
  };
}

export function statementToReport(
  built: BuiltStatement,
  period: ReportingPeriod
): FinancialReportStatement {
  const lines: FinancialReportLine[] = [];
  for (let i = 0; i < built.lines.length; i++) {
    lines.push(lineFromStatement(built.lines[i]));
  }
  return {
    kind: built.kind,
    title: built.title,
    layoutName: built.layoutName,
    savedLayout: built.savedLayout,
    period: period,
    columns: FINANCIAL_REPORT_COLUMNS,
    lines: lines,
    recon: built.recon
      ? { status: built.recon.status, label: built.recon.label, note: built.recon.note }
      : undefined,
  };
}

function cfPriorAmount(sectionId: string, prior: CashFlowStatement["prior"]) {
  if (!prior) return null;
  if (sectionId === "operating") return prior.operating;
  if (sectionId === "investing") return prior.investing;
  if (sectionId === "financing") return prior.financing;
  if (sectionId === "other") return prior.other;
  if (sectionId === "net") return prior.netChange;
  if (sectionId === "cash") return prior.endCash;
  return null;
}

function cfLine(
  id: string,
  label: string,
  kind: CashFlowReportLine["kind"],
  sectionId: string,
  indent: number,
  amount: number,
  prior: number | null
): CashFlowReportLine {
  return {
    id: id,
    label: label,
    kind: kind,
    sectionId: sectionId,
    indent: indent,
    values: {
      amount: amount,
      priorYear: prior,
      variance: prior == null ? null : amount - prior,
    },
  };
}

export function cashFlowToReport(
  built: CashFlowStatement,
  period: ReportingPeriod
): CashFlowReportStatement {
  const lines: CashFlowReportLine[] = [];
  const sections: CfSection[] = built.sections || [];
  lines.push(cfLine("begin-cash", "Beginning cash", "line", "cash", 0, built.beginCash, built.prior ? built.prior.beginCash : null));
  for (let s = 0; s < sections.length; s++) {
    const section = sections[s];
    lines.push(cfLine(section.id + "-h", section.title, "header", section.id, 0, 0, null));
    const rows = section.lines || [];
    for (let i = 0; i < rows.length; i++) {
      lines.push(cfLine(rows[i].id, rows[i].label, "line", section.id, 1, rows[i].amount, null));
    }
    lines.push(
      cfLine(section.id + "-total", section.title + " total", "subtotal", section.id, 0, section.total, cfPriorAmount(section.id, built.prior))
    );
  }
  lines.push(cfLine("net-change", "Net change in cash", "total", "net", 0, built.netChange, cfPriorAmount("net", built.prior)));
  lines.push(cfLine("end-cash", "Ending cash", "total", "cash", 0, built.endCash, cfPriorAmount("cash", built.prior)));
  const periodActivity =
    built.periodActivity != null ? built.periodActivity : (built.operating || 0) + (built.investing || 0) + (built.financing || 0);
  return {
    kind: "cf",
    title: "Cash Flow",
    period: period,
    columns: CASH_FLOW_REPORT_COLUMNS,
    lines: lines,
    ties: !!built.ties,
    tieDiff: built.tieDiff || 0,
    beginCash: built.beginCash,
    endCash: built.endCash,
    netChange: built.netChange,
    periodActivity: periodActivity,
    impliedEndCash: built.impliedEndCash != null ? built.impliedEndCash : (built.beginCash || 0) + periodActivity,
    recon: built.recon
      ? { status: built.recon.status, label: built.recon.label, note: built.recon.note }
      : undefined,
  };
}

function findLineValue(stmt: FinancialReportStatement | null, id: string, field: keyof FinancialReportValues) {
  if (!stmt) return 0;
  for (let i = 0; i < stmt.lines.length; i++) {
    if (stmt.lines[i].id === id) return stmt.lines[i].values[field] || 0;
  }
  return 0;
}

export function packageHeadlines(opts: {
  pl: FinancialReportStatement | null;
  bs: FinancialReportStatement | null;
  cf: CashFlowReportStatement | null;
}): FinancialReportingHeadline[] {
  const out: FinancialReportingHeadline[] = [];
  if (opts.pl) {
    out.push({
      id: "pl-net-income",
      label: "Net income YTD",
      statement: "pl",
      value: findLineValue(opts.pl, "net-income", "ytd"),
      format: "money",
    });
  }
  if (opts.bs) {
    out.push({
      id: "bs-total-assets",
      label: "Total assets",
      statement: "bs",
      value: findLineValue(opts.bs, "total-assets", "ytd"),
      format: "money",
    });
  }
  if (opts.cf) {
    out.push({
      id: "cf-net-change",
      label: "Net change in cash",
      statement: "cf",
      value: opts.cf.netChange,
      format: "money",
    });
  }
  return out;
}

export function lineToPdfRow(line: FinancialReportLine): FinancialReportPdfRow {
  const hideMoney = line.kind === "header" || line.kind === "spacer";
  const cells: FinancialReportPdfCell[] = [
    { key: "line", text: line.label, align: "left" },
  ];
  for (let i = 0; i < FINANCIAL_REPORT_COLUMNS.length; i++) {
    const col = FINANCIAL_REPORT_COLUMNS[i];
    cells.push({
      key: col.id,
      text: hideMoney ? "" : formatReportValue(col.format, line.values[col.id]),
      align: col.pdfAlign,
    });
  }
  return {
    id: line.id,
    kind: line.kind,
    indent: line.indent,
    bold: line.kind === "total" || line.kind === "subtotal" || line.kind === "header",
    cells: cells,
  };
}

export function statementToPdfRows(stmt: FinancialReportStatement | null): FinancialReportPdfRow[] {
  const out: FinancialReportPdfRow[] = [];
  if (!stmt) return out;
  for (let i = 0; i < stmt.lines.length; i++) {
    if (stmt.lines[i].kind === "spacer") continue;
    out.push(lineToPdfRow(stmt.lines[i]));
  }
  return out;
}
