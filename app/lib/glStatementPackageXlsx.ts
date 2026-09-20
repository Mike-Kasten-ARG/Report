import type { CashFlowStatement } from "./glCashFlow";
import { statementExportColumns, statementExportRows, type BuiltStatement } from "./glStatement";
import { statementPackageScopeLabel } from "./glStatementPackage";
import type { PackageBudgetComparison, PackageBudgetMoneyRow } from "./glStatementPackageBudget";
import { packageBudgetCoverValue } from "./glStatementPackageBudget";
import { buildXlsxWorkbook, type XlsxSheet } from "./writeXlsx";

const BUDGET_COLUMNS = [
  { key: "glNum", label: "Account" },
  { key: "glDesc", label: "Description" },
  { key: "groupCode", label: "Group" },
  { key: "periodLabel", label: "Period" },
  { key: "actual", label: "Actual", format: "money" },
  { key: "budget", label: "Budget", format: "money" },
  { key: "variance", label: "Variance", format: "money" },
  { key: "variancePct", label: "Var %", format: "number" },
];

const VERSION_COLUMNS = [
  { key: "selected", label: "Used" },
  { key: "name", label: "Budget" },
  { key: "fiscalYear", label: "Fiscal year" },
  { key: "status", label: "Status" },
  { key: "lineCount", label: "Lines", format: "number" },
];

function cashFlowExportRows(cf: CashFlowStatement) {
  const rows: Array<Record<string, unknown>> = [
    { line: "Beginning cash", kind: "total", amount: cf.beginCash },
    { line: "Net income", kind: "line", amount: cf.netIncome },
  ];
  const sections = cf.sections || [];
  for (let i = 0; i < sections.length; i++) {
    const section = sections[i];
    rows.push({ line: section.title, kind: "header", amount: "" });
    const lines = section.lines || [];
    for (let j = 0; j < lines.length; j++) {
      rows.push({ line: "  " + lines[j].label, kind: "line", amount: lines[j].amount });
    }
    rows.push({ line: "  Total " + section.title, kind: "subtotal", amount: section.total });
  }
  rows.push({ line: "Net change", kind: "total", amount: cf.netChange });
  rows.push({ line: "Ending cash", kind: "total", amount: cf.endCash });
  if (!cf.ties) {
    rows.push({ line: "Does not tie to cash", kind: "note", amount: cf.tieDiff });
  }
  return rows;
}

function budgetRowsOrEmpty(cmp: PackageBudgetComparison, rows: PackageBudgetMoneyRow[]) {
  if (!cmp.hasBudget) {
    return [
      {
        glNum: "",
        glDesc: cmp.emptyReason || "No stored budget.",
        groupCode: "",
        periodLabel: cmp.periodLabel,
        actual: "",
        budget: "",
        variance: "",
        variancePct: "",
      },
    ];
  }
  if (!rows.length) {
    return [
      {
        glNum: "",
        glDesc: "No budget lines in this period. Budget comparisons were not invented.",
        groupCode: "",
        periodLabel: cmp.periodLabel,
        actual: "",
        budget: "",
        variance: "",
        variancePct: "",
      },
    ];
  }
  const out: Array<Record<string, unknown>> = [];
  for (let i = 0; i < rows.length; i++) out.push(rows[i]);
  const totals = rows === cmp.ytdRows ? cmp.ytdTotals : cmp.periodTotals;
  out.push({
    glNum: "",
    glDesc: "Total",
    groupCode: "",
    periodLabel: rows === cmp.ytdRows ? "YTD" : cmp.periodLabel,
    actual: totals.actual,
    budget: totals.budget,
    variance: totals.variance,
    variancePct: totals.variancePct,
  });
  return out;
}

export function statementPackageWorkbookSheets(input: {
  pl: BuiltStatement;
  bs: BuiltStatement;
  cashFlow: CashFlowStatement;
  budget: PackageBudgetComparison;
  tenantName?: string | null;
  companyTag?: string | null;
  generatedAt?: string | null;
}): XlsxSheet[] {
  const scope = statementPackageScopeLabel({
    tenantName: input.tenantName,
    companyTag: input.companyTag,
  });
  const versionRows = input.budget.versions.map(function (row) {
    return {
      selected: row.selected ? "Yes" : "",
      name: row.name,
      fiscalYear: row.fiscalYear,
      status: row.status,
      lineCount: row.lineCount,
    };
  });
  return [
    {
      sheetName: "Cover",
      columns: [
        { key: "item", label: "Item" },
        { key: "value", label: "Value" },
      ],
      rows: [
        { item: "Tenant", value: scope },
        { item: "Period", value: input.pl.asOf.label },
        { item: "P&L layout", value: input.pl.layoutName + (input.pl.savedLayout ? " (saved)" : "") },
        { item: "Balance Sheet layout", value: input.bs.layoutName + (input.bs.savedLayout ? " (saved)" : "") },
        { item: "Budget comparison", value: packageBudgetCoverValue(input.budget) },
        { item: "Prepared", value: input.generatedAt || "" },
        {
          item: "Contents",
          value: "Profit & Loss, Balance Sheet, Cash Flow, Budget vs Actual, Budget YTD, Budget versions",
        },
      ],
      note: "Same period, tenant scope, and layouts as GL Dash. Missing budgets are left blank — they are not invented.",
    },
    {
      sheetName: "Profit & Loss",
      columns: statementExportColumns(),
      rows: statementExportRows(input.pl),
      note: input.pl.asOf.label + " · " + input.pl.recon.label,
    },
    {
      sheetName: "Balance Sheet",
      columns: statementExportColumns(),
      rows: statementExportRows(input.bs),
      note: input.bs.asOf.label + " · " + input.bs.recon.label,
    },
    {
      sheetName: "Cash Flow",
      columns: [
        { key: "line", label: "Line" },
        { key: "kind", label: "Kind" },
        { key: "amount", label: "Amount", format: "money" },
      ],
      rows: cashFlowExportRows(input.cashFlow),
      note: "Indirect method · YTD through " + (input.cashFlow.asOfLabel || input.cashFlow.asOf),
    },
    {
      sheetName: "Budget vs Actual",
      columns: BUDGET_COLUMNS,
      rows: budgetRowsOrEmpty(input.budget, input.budget.periodRows),
      note: input.budget.hasBudget
        ? input.budget.budgetName + " · " + input.budget.periodLabel + " · " + input.budget.budgetStatus
        : input.budget.emptyReason || undefined,
    },
    {
      sheetName: "Budget YTD",
      columns: BUDGET_COLUMNS,
      rows: budgetRowsOrEmpty(input.budget, input.budget.ytdRows),
      note: input.budget.hasBudget
        ? input.budget.budgetName + " · YTD " + input.budget.periodLabel
        : input.budget.emptyReason || undefined,
    },
    {
      sheetName: "Budget versions",
      columns: VERSION_COLUMNS,
      rows: versionRows.length
        ? versionRows
        : [
            {
              selected: "",
              name: input.budget.emptyReason || "No stored budget versions for this fiscal year.",
              fiscalYear: input.budget.year ? String(input.budget.year) : "",
              status: "",
              lineCount: "",
            },
          ],
    },
  ];
}

export function buildStatementPackageXlsx(input: {
  pl: BuiltStatement;
  bs: BuiltStatement;
  cashFlow: CashFlowStatement;
  budget: PackageBudgetComparison;
  tenantName?: string | null;
  companyTag?: string | null;
  generatedAt?: string | null;
}) {
  return buildXlsxWorkbook({ sheets: statementPackageWorkbookSheets(input) });
}
