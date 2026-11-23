import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { periodsForCombinedView, type GlPeriod } from "./glLib";
import {
  annotateMappingRows,
  formatPlReconAdminStrip,
  formatPlReconComparison,
  PL_ACTUAL_BUDGET_COLUMNS,
  PL_INCOME_SUMMARY_UNAVAILABLE,
  STATEMENT_MONEY_COLUMNS,
  buildStatement,
  defaultLineIdForGroup,
  defaultPlLayout,
  finishMoney,
  mappingCatalog,
  parseStatementKind,
  parseStatementBudgetPick,
  pickStatementBudget,
  plIncomeSummaryUnavailable,
  plLineNiSign,
  resolveLineId,
  resolveStatementAsOf,
  statementExportColumns,
  statementExportRows,
} from "./glStatement";
import { buildStatementPdf, statementPdfHeaderLayout } from "./glStatementPdf";
import { fmtAcct } from "./glFormat";
import { contrastRatio, DARK_THEME_TOKENS, LIGHT_THEME_TOKENS } from "./theme/appearance";
import { CODER_1_PERIOD_IMPORT, statementAsOfForColumns } from "./glStatementPeriod";
import { catalogReportingPeriods, parseReportingPeriodQuery, resolveReportingPeriod } from "app/lib/financial-reporting";
import { buildCashFlowStatement } from "./glCashFlow";

function period(partial: Partial<GlPeriod> & { glNum: string; groupCode: string; statement: "IS" | "BS" | "Other" }): GlPeriod {
  return {
    glNum: partial.glNum,
    glDesc: partial.glDesc || partial.glNum,
    groupCode: partial.groupCode,
    groupDesc: partial.groupDesc || partial.groupCode,
    reports: partial.reports || "",
    statement: partial.statement,
    fiscalYear: partial.fiscalYear || "26",
    period: partial.period || 12,
    endDate: partial.endDate || "2026-12-31",
    endBal: partial.endBal == null ? 0 : partial.endBal,
    amount: partial.amount == null ? 0 : partial.amount,
  };
}

test("Inform groups map onto formatted P&L and balance-sheet lines", function () {
  assert.equal(parseStatementKind("Balance Sheet"), "bs");
  assert.equal(defaultLineIdForGroup("pl", "PSI"), "sales-product");
  assert.equal(defaultLineIdForGroup("pl", "REV"), "sales-product");
  assert.equal(defaultLineIdForGroup("pl", "SALES"), "sales-product");
  assert.equal(defaultLineIdForGroup("pl", "LABEXP"), "payroll");
  assert.equal(defaultLineIdForGroup("pl", "PERS"), "payroll");
  assert.equal(defaultLineIdForGroup("pl", "COS"), "cogs");
  assert.equal(defaultLineIdForGroup("bs", "B CASH"), "cash");
  assert.equal(defaultLineIdForGroup("bs", "IS"), "income-summary");
  assert.equal(resolveLineId("pl", "PSI", "4000", "IS", { groups: { PSI: "sales-other" }, accounts: {} }), "sales-other");
  assert.equal(resolveLineId("pl", "PSI", "4000", "IS", { groups: {}, accounts: { "4000": "rebates" } }), "rebates");
});

test("P&L has current, YTD, prior year, and variance on expandable lines", function () {
  const periods = [
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 12, fiscalYear: "26", amount: 100, endBal: 1200 }),
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 11, fiscalYear: "26", amount: 80, endBal: 1100 }),
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 12, fiscalYear: "25", amount: 90, endBal: 1000 }),
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 11, fiscalYear: "25", amount: 70, endBal: 910 }),
    period({ glNum: "5000", groupCode: "COS", statement: "IS", period: 12, fiscalYear: "26", amount: 40, endBal: 400 }),
    period({ glNum: "5000", groupCode: "COS", statement: "IS", period: 11, fiscalYear: "26", amount: 30, endBal: 360 }),
    period({ glNum: "5000", groupCode: "COS", statement: "IS", period: 12, fiscalYear: "25", amount: 35, endBal: 350 }),
    period({ glNum: "5000", groupCode: "COS", statement: "IS", period: 11, fiscalYear: "25", amount: 25, endBal: 315 }),
  ];
  const asOf = resolveStatementAsOf(periods, 2026, 12);
  assert.equal(asOf.year, 2026);
  assert.equal(asOf.period, 12);
  const built = buildStatement({ kind: "pl", periods: periods, year: 2026, month: 12 });
  assert.equal(built.scope.kind, "consolidated");
  assert.equal(built.scope.label, "Consolidated company");
  const sales = built.lines.find(function (row) {
    return row.id === "sales-product";
  });
  assert.equal(sales && sales.money.current, 100);
  assert.equal(sales && sales.money.ytd, 180);
  assert.equal(sales && sales.money.priorYear, 160);
  assert.equal(sales && sales.money.variance, 20);
  assert.equal(sales && sales.money.budget, null);
  assert.equal(sales && sales.money.vsBudget, null);
  assert.equal(sales && sales.money.vsBudgetPct, null);
  const gp = built.lines.find(function (row) {
    return row.id === "gross-profit";
  });
  assert.equal(gp && gp.money.ytd, 110);
  assert.ok(built.accounts.length >= 2);
  assert.ok(statementExportRows(built).length > 4);
});

test("statement money has budget plus $ and % variance vs prior year and vs budget", function () {
  const withBudget = finishMoney(100, 180, 160, 150);
  assert.equal(withBudget.current, 100);
  assert.equal(withBudget.ytd, 180);
  assert.equal(withBudget.priorYear, 160);
  assert.equal(withBudget.budget, 150);
  assert.equal(withBudget.variance, 20);
  assert.ok(withBudget.variancePct != null && Math.abs(withBudget.variancePct - 20 / 160) < 1e-9);
  assert.equal(withBudget.vsBudget, 30);
  assert.ok(withBudget.vsBudgetPct != null && Math.abs(withBudget.vsBudgetPct - 30 / 150) < 1e-9);
  const noBudget = finishMoney(100, 180, 160, null);
  assert.equal(noBudget.budget, null);
  assert.equal(noBudget.vsBudget, null);
  assert.equal(noBudget.vsBudgetPct, null);
  const zeroPrior = finishMoney(10, 10, 0, 0);
  assert.equal(zeroPrior.variancePct, null);
  assert.equal(zeroPrior.vsBudgetPct, null);
});

test("P&L rolls budget lines onto the same mapped statement lines as actuals", function () {
  const periods = [
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 12, fiscalYear: "26", amount: 100, endBal: 1200 }),
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 11, fiscalYear: "26", amount: 80, endBal: 1100 }),
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 12, fiscalYear: "25", amount: 90, endBal: 1000 }),
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 11, fiscalYear: "25", amount: 70, endBal: 910 }),
  ];
  const built = buildStatement({
    kind: "pl",
    periods: periods,
    year: 2026,
    month: 12,
    budgetId: "bud-1",
    budgetName: "FY2026 Operating",
    budgetLines: [
      { glNum: "4000", groupCode: "PSI", period: 11, amount: 70 },
      { glNum: "4000", groupCode: "PSI", period: 12, amount: 80 },
      { glNum: "4000", groupCode: "PSI", period: 10, amount: 50 },
    ],
  });
  const sales = built.lines.find(function (row) {
    return row.id === "sales-product";
  });
  assert.equal(built.budget.name, "FY2026 Operating");
  assert.equal(sales && sales.money.current, 100);
  assert.equal(sales && sales.money.ytd, 180);
  assert.equal(sales && sales.money.priorYear, 160);
  assert.equal(sales && sales.money.budget, 200);
  assert.equal(sales && sales.money.variance, 20);
  assert.equal(sales && sales.money.vsBudget, -20);
  const gp = built.lines.find(function (row) {
    return row.id === "gross-profit";
  });
  assert.equal(gp && gp.money.budget, 200);
});

test("pickStatementBudget prefers an active budget for the fiscal year", function () {
  const picked = pickStatementBudget(
    [
      { id: "old", fiscalYear: "2025", status: "active", updatedAt: "2026-01-01" },
      { id: "draft", fiscalYear: "2026", status: "draft", updatedAt: "2026-09-01" },
      { id: "live", fiscalYear: "26", status: "active", updatedAt: "2026-08-01" },
    ],
    2026,
    null
  );
  assert.equal(picked && picked.id, "live");
  const pinned = pickStatementBudget(
    [
      { id: "live", fiscalYear: "2026", status: "active", updatedAt: "2026-08-01" },
      { id: "other", fiscalYear: "2026", status: "draft", updatedAt: "2026-09-01" },
    ],
    2026,
    "other"
  );
  assert.equal(pinned && pinned.id, "other");
  const byVersion = pickStatementBudget(
    [
      { id: "orig", fiscalYear: "2026", status: "active", updatedAt: "2026-09-01", versionKind: "original" },
      { id: "rev", fiscalYear: "2026", status: "active", updatedAt: "2026-09-02", versionKind: "revised" },
    ],
    2026,
    { versionKind: "revised" }
  );
  assert.equal(byVersion && byVersion.id, "rev");
  const fromUrl = parseStatementBudgetPick(new URLSearchParams("budgetId=rev&versionKind=revised"));
  assert.equal(fromUrl.budgetId, "rev");
  assert.equal(fromUrl.versionKind, "revised");
  const aliases = parseStatementBudgetPick(new URLSearchParams("budget=orig&version=original&scope=company"));
  assert.equal(aliases.budgetId, "orig");
  assert.equal(aliases.versionKind, "original");
  assert.equal(aliases.scopeKind, "company");
});

test("period adapter uses resolveReportingPeriod from app/lib/financial-reporting", function () {
  const periods = [
    period({
      glNum: "4000",
      groupCode: "PSI",
      statement: "IS",
      period: 3,
      fiscalYear: "26",
      endDate: "2025-09-30",
      amount: 100,
      endBal: 100,
    }),
    period({
      glNum: "4000",
      groupCode: "PSI",
      statement: "IS",
      period: 1,
      fiscalYear: "26",
      endDate: "2025-07-31",
      amount: 10,
      endBal: 10,
    }),
  ];
  const params = new URLSearchParams("year=2026&month=3");
  const asOf = statementAsOfForColumns(periods, params);
  const selected = resolveReportingPeriod(
    catalogReportingPeriods(periods),
    parseReportingPeriodQuery(params)
  );
  assert.equal(CODER_1_PERIOD_IMPORT, "app/lib/financial-reporting");
  assert.ok(selected);
  assert.equal(asOf.year, selected.fiscalYear);
  assert.equal(asOf.period, selected.fiscalPeriod);
  assert.equal(asOf.label, selected.fiscalLabel);
  assert.equal(asOf.year, 2026);
  assert.equal(asOf.period, 3);
  assert.equal(asOf.label, "FY 2026 P03");
});

test("shared statement columns cover current, YTD, prior year, budget, and both variances", function () {
  const keys = STATEMENT_MONEY_COLUMNS.map(function (col) {
    return col.key;
  });
  assert.deepEqual(keys, [
    "current",
    "ytd",
    "priorYear",
    "budget",
    "variance",
    "variancePct",
    "vsBudget",
    "vsBudgetPct",
  ]);
  const exportKeys = statementExportColumns().map(function (col) {
    return col.key;
  });
  assert.equal(exportKeys.indexOf("budget") >= 0, true);
  assert.equal(exportKeys.indexOf("vsBudget") >= 0, true);
  assert.equal(exportKeys.indexOf("vsBudgetPct") >= 0, true);
  assert.deepEqual(
    PL_ACTUAL_BUDGET_COLUMNS.map(function (col) {
      return col.label;
    }),
    ["Actual", "Budget", "Var $", "Var %"]
  );
  assert.equal(STATEMENT_MONEY_COLUMNS.filter(function (col) { return col.key === "current"; })[0].label, "Actual");
  assert.equal(STATEMENT_MONEY_COLUMNS.filter(function (col) { return col.key === "vsBudget"; })[0].label, "Var $");
});

test("balance sheet recon badge is RECONCILED when the as-of trial balance ties", function () {
  const periods = [
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", period: 12, endBal: 130, amount: 5 }),
    period({ glNum: "2000", groupCode: "B AP", statement: "BS", period: 12, endBal: 80, amount: 2 }),
    period({ glNum: "3000", groupCode: "B RE", statement: "BS", period: 12, endBal: 0, amount: 0 }),
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 12, amount: 50, endBal: 50 }),
  ];
  const built = buildStatement({ kind: "bs", periods: periods, year: 2026, month: 12 });
  const cash = built.lines.find(function (row) {
    return row.id === "cash";
  });
  const ap = built.lines.find(function (row) {
    return row.id === "ap";
  });
  assert.equal(cash && cash.money.ytd, 130);
  assert.equal(ap && ap.money.ytd, 80);
  const cyNi = built.lines.find(function (row) {
    return row.id === "current-year-ni";
  });
  assert.equal(cyNi && cyNi.money.ytd, 50);
  assert.equal(built.recon.status, "reconciled");
  assert.match(built.recon.label, /RECONCILED/i);
  const catalog = mappingCatalog(periods, "bs", { groups: {}, accounts: {} });
  assert.equal(
    catalog.some(function (row) {
      return row.glNum === "4000";
    }),
    false
  );
});

test("P&L badge is RECONCILED when net income ties to as-of Income Summary, not a 12-month sum", function () {
  const periods = [
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 11, amount: 80, endBal: 80 }),
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 12, amount: 20, endBal: 100 }),
    period({ glNum: "5000", groupCode: "COS", statement: "IS", period: 11, amount: 30, endBal: 30 }),
    period({ glNum: "5000", groupCode: "COS", statement: "IS", period: 12, amount: 10, endBal: 40 }),
    period({ glNum: "3900", groupCode: "IS", statement: "BS", period: 11, amount: 50, endBal: 50 }),
    period({ glNum: "3900", groupCode: "IS", statement: "BS", period: 12, amount: 60, endBal: 60 }),
  ];
  const built = buildStatement({ kind: "pl", periods: periods, year: 2026, month: 12 });
  assert.equal(built.recon.netIncome, 60);
  assert.equal(built.recon.incomeSummary, 60);
  assert.equal(built.recon.status, "reconciled");
  assert.equal(built.recon.label, "RECONCILED");
  assert.equal(built.recon.incomeSummaryAvailable, true);
  assert.doesNotMatch(built.recon.note, /difference/i);
  assert.match(built.recon.note, /\$1/);
  assert.equal(built.recon.difference, 0);
});

test("unmapped debit P&L groups land on other operating and are exposed in Mapping", function () {
  const periods = [
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 12, amount: 100, endBal: 100 }),
    period({ glNum: "6100", groupCode: "WEIRD", statement: "IS", period: 12, amount: 15, endBal: 15 }),
    period({ glNum: "3900", groupCode: "IS", statement: "BS", period: 12, amount: 85, endBal: 85 }),
  ];
  const built = buildStatement({ kind: "pl", periods: periods, year: 2026, month: 12 });
  assert.equal(resolveLineId("pl", "WEIRD", "6100", "IS", { groups: {}, accounts: {} }), "other-opex");
  assert.ok(built.unmappedGroups.indexOf("WEIRD") >= 0);
  const catalog = annotateMappingRows(mappingCatalog(periods, "pl", { groups: {}, accounts: {} }), built);
  const weird = catalog.find(function (row) {
    return row.glNum === "6100";
  });
  assert.equal(weird && weird.issue, "unmapped");
  assert.equal(built.recon.status, "reconciled");
});

test("OTHCOGS reconciling items are excluded from net income (prod NI, no double-count)", function () {
  const periods = [
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 12, amount: 100, endBal: 100 }),
    period({ glNum: "5000", groupCode: "COS", statement: "IS", period: 12, amount: 40, endBal: 40 }),
    period({ glNum: "5099", groupCode: "OTHCOGS", statement: "IS", period: 12, amount: 6.229, endBal: 6.229 }),
    period({ glNum: "3900", groupCode: "IS", statement: "BS", period: 12, amount: 60, endBal: 60 }),
  ];
  const open = buildStatement({ kind: "pl", periods: periods, year: 2026, month: 12 });
  assert.equal(plLineNiSign("exclude-ni"), 0);
  const niLine = defaultPlLayout().lines.find(function (row) {
    return row.id === "net-income";
  });
  assert.deepEqual(niLine && niLine.sumIds, ["gross-profit", "neg-opex", "other-pl"]);
  assert.equal(open.recon.netIncome, 60);
  const cf = buildCashFlowStatement(periods, 2026, 12);
  assert.ok(cf);
  assert.equal(cf.netIncome, 60);
  const excluded = open.lines.find(function (row) {
    return row.id === "exclude-ni";
  });
  assert.ok(excluded && Math.abs(excluded.money.ytd - 6.229) < 0.01);
  const forced = buildStatement({
    kind: "pl",
    periods: periods,
    year: 2026,
    month: 12,
    mapping: { groups: { OTHCOGS: "cogs" }, accounts: {} },
  });
  assert.equal(forced.recon.status, "review_required");
  assert.ok(Math.abs(forced.recon.difference + 6.229) < 0.01);
});

test("balance sheet Actual current-year earnings uses YTD in every column", function () {
  const periods = [
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", period: 9, endBal: 160, amount: 10 }),
    period({ glNum: "2000", groupCode: "B AP", statement: "BS", period: 9, endBal: 80, amount: 2 }),
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 8, amount: 70, endBal: 70 }),
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 9, amount: 10, endBal: 80 }),
  ];
  const built = buildStatement({ kind: "bs", periods: periods, year: 2026, month: 9 });
  const cyNi = built.lines.find(function (row) {
    return row.id === "current-year-ni";
  });
  assert.equal(cyNi && cyNi.money.current, 80);
  assert.equal(cyNi && cyNi.money.ytd, 80);
  assert.equal(built.recon.status, "reconciled");
});

test("balance sheet $6k gap on a $13M book is REVIEW REQUIRED, not hidden by 0.1%", function () {
  const periods = [
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", period: 9, endBal: 12936718.62, amount: 0 }),
    period({ glNum: "2000", groupCode: "B AP", statement: "BS", period: 9, endBal: 3625231.17, amount: 0 }),
    period({ glNum: "3000", groupCode: "B RE", statement: "BS", period: 9, endBal: 7339648.24, amount: 0 }),
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 9, amount: 1965609.74, endBal: 1965609.74 }),
  ];
  const built = buildStatement({ kind: "bs", periods: periods, year: 2026, month: 9 });
  assert.equal(built.recon.status, "review_required");
  assert.ok(Math.abs(built.recon.difference) > 1);
});

test("current month defaults to the last period with P&L activity, not an empty P12", function () {
  const periods = [
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 8, endDate: "2026-08-31", amount: 90, endBal: 900 }),
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 12, endDate: "2026-12-31", amount: 0, endBal: 900 }),
    period({ glNum: "5000", groupCode: "COS", statement: "IS", period: 8, endDate: "2026-08-31", amount: 30, endBal: 300 }),
    period({ glNum: "5000", groupCode: "COS", statement: "IS", period: 12, endDate: "2026-12-31", amount: 0, endBal: 300 }),
    period({ glNum: "3900", groupCode: "IS", statement: "BS", period: 8, endDate: "2026-08-31", amount: 600, endBal: 600 }),
    period({ glNum: "3900", groupCode: "IS", statement: "BS", period: 12, endDate: "2026-12-31", amount: 600, endBal: 600 }),
  ];
  const auto = resolveStatementAsOf(periods, 2026, null);
  assert.equal(auto.period, 8);
  assert.equal(auto.explicit, false);
  assert.equal(auto.label, "Aug 2026 (to date)");
  const built = buildStatement({ kind: "pl", periods: periods, year: 2026, month: null });
  const sales = built.lines.find(function (row) {
    return row.id === "sales-product";
  });
  assert.equal(sales && sales.money.current, 90);
  const forced = buildStatement({ kind: "pl", periods: periods, year: 2026, month: 12 });
  const forcedSales = forced.lines.find(function (row) {
    return row.id === "sales-product";
  });
  assert.equal(forcedSales && forcedSales.money.current, 0);
});

test("statement PDF includes budget and both variance columns", function () {
  const periods = [
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 12, fiscalYear: "26", amount: 100, endBal: 1200 }),
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 11, fiscalYear: "26", amount: 80, endBal: 1100 }),
  ];
  const built = buildStatement({
    kind: "pl",
    periods: periods,
    year: 2026,
    month: 12,
    budgetName: "FY2026 Operating",
    budgetLines: [{ glNum: "4000", groupCode: "PSI", period: 12, amount: 90 }],
  });
  const pdf = buildStatementPdf(built).toString("latin1");
  assert.match(pdf, /Budget/);
  assert.match(pdf, /vs PY/);
  assert.match(pdf, /vs Bud/);
});

test("statement UI and PDF reuse STATEMENT_MONEY_COLUMNS and the glFormat display layer", function () {
  const view = readFileSync(new URL("../components/GlStatementView.tsx", import.meta.url), "utf8");
  const pdf = readFileSync(new URL("./glStatementPdf.ts", import.meta.url), "utf8");
  const load = readFileSync(new URL("./glStatementLoad.ts", import.meta.url), "utf8");
  assert.equal(view.indexOf("statementColumnsFor") >= 0, true);
  assert.equal(view.indexOf("PL_ACTUAL_BUDGET_COLUMNS") >= 0, true);
  assert.equal(view.indexOf("gl-statement-budgets-with") >= 0, true);
  assert.equal(view.indexOf("gl-statement-budgets-without") >= 0, true);
  assert.equal(view.indexOf("gl-statement-budget-empty") >= 0, true);
  assert.equal(view.indexOf("fmtAcct") >= 0, true);
  assert.equal(view.indexOf("fmtPct") >= 0, true);
  assert.equal(view.indexOf("formatPlReconAdminStrip") >= 0, true);
  assert.equal(view.indexOf("data.recon.difference") >= 0, false);
  assert.equal(view.indexOf("data.recon.incomeSummary") >= 0, false);
  assert.match(view, /text-amber-800 dark:text-amber-200/);
  assert.equal(view.indexOf("text-amber-200/90") >= 0, false);
  assert.ok(contrastRatio("#92400e", "#ffffff") >= 4.5, "amber-800 on white");
  assert.ok(contrastRatio("#92400e", LIGHT_THEME_TOKENS.dark) >= 4.5, "amber-800 on light page");
  assert.ok(contrastRatio("#fde68a", DARK_THEME_TOKENS.card) >= 4.5, "amber-200 on dark card");
  assert.ok(contrastRatio("#fde68a", DARK_THEME_TOKENS.dark) >= 4.5, "amber-200 on dark page");
  assert.ok(contrastRatio("#fde68a", "#ffffff") < 2, "raw amber-200 fails Light AA");
  assert.equal(pdf.indexOf("STATEMENT_MONEY_COLUMNS") >= 0, true);
  assert.equal(pdf.indexOf("fmtAcct") >= 0, true);
  assert.equal(pdf.indexOf("wrapToWidth(stamp.meta") >= 0, true);
  assert.equal(pdf.indexOf("BASE_HEADER_H = 78") >= 0, true);
  assert.equal(pdf.indexOf("statementPdfHeaderH") >= 0, true);
  assert.equal(pdf.indexOf("metaLineCount - 2") >= 0, true);
  assert.equal(load.indexOf("resolveStatementPeriod") >= 0, true);
  assert.equal(load.indexOf("statementAsOfForColumns") >= 0, true);
  assert.equal(load.indexOf("pickStatementBudget") >= 0, true);
  assert.equal(load.indexOf("parseStatementBudgetPick") >= 0, true);
  assert.equal(load.indexOf("catalog: resolved.catalog") >= 0, true);
  assert.equal(load.indexOf("from \"app/lib/glBudget\"") >= 0, true);
  assert.equal(load.indexOf("FinancialPeriodSelector") >= 0, false);
  assert.equal(load.indexOf("loadFinancialReportingPackage") >= 0, false);
  const periodAdapter = readFileSync(new URL("./glStatementPeriod.ts", import.meta.url), "utf8");
  assert.equal(periodAdapter.indexOf("TODO(coder-1)") >= 0, false);
  assert.equal(periodAdapter.indexOf("from \"app/lib/financial-reporting\"") >= 0, true);
  assert.equal(periodAdapter.indexOf("parseReportingPeriodQuery") >= 0, true);
  assert.equal(periodAdapter.indexOf("catalogReportingPeriods") >= 0, true);
  assert.equal(periodAdapter.indexOf("resolveReportingPeriod") >= 0, true);
});

test("combined P&L gross profit equals the sum of tenant GPs when the same GL is COS vs LABEXP / OPE vs FREIGHT", function () {
  function gpYtd(periods: GlPeriod[]) {
    const built = buildStatement({ kind: "pl", periods: periods, year: 2026, month: 12 });
    const gp = built.lines.find(function (row) {
      return row.id === "gross-profit";
    });
    return gp ? gp.money.ytd : 0;
  }
  const cpg: GlPeriod[] = [
    period({ glNum: "40000000", groupCode: "REV", statement: "IS", amount: 100000, endBal: 100000 }),
    period({ glNum: "51000000", groupCode: "COS", statement: "IS", amount: 40000, endBal: 40000 }),
    period({ glNum: "60280000", groupCode: "COS", statement: "IS", amount: 31241.18, endBal: 31241.18 }),
    period({ glNum: "63000000", groupCode: "OPE", statement: "IS", amount: 30996.41, endBal: 30996.41 }),
  ];
  const bf: GlPeriod[] = [
    period({ glNum: "40000000", groupCode: "REV", statement: "IS", amount: 50000, endBal: 50000 }),
    period({ glNum: "51000000", groupCode: "COS", statement: "IS", amount: 20000, endBal: 20000 }),
    period({ glNum: "60280000", groupCode: "LABEXP", statement: "IS", amount: 11200, endBal: 11200 }),
    period({ glNum: "63000000", groupCode: "FREIGHT", statement: "IS", amount: 0, endBal: 0 }),
  ];
  const cpgGp = gpYtd(cpg);
  const bfGp = gpYtd(bf);
  const combinedGp = gpYtd(periodsForCombinedView(cpg.concat(bf), "combined"));
  const round2 = function (n: number) {
    return Math.round(n * 100) / 100;
  };
  assert.equal(round2(combinedGp), round2(cpgGp + bfGp));
  // Old account-only merge dumped BF 11,200 LABEXP + CPG 30,996.41 OPE into COS/FREIGHT.
  assert.equal(round2(cpgGp + bfGp - combinedGp), 0);
  assert.equal(round2(11200 + 30996.41), 42196.41);
});

test("P&L recon is a single status when Income Summary is absent, with no $0.00 comparison", function () {
  const periods = [
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 12, amount: 2839941.35, endBal: 2839941.35 }),
  ];
  const built = buildStatement({ kind: "pl", periods: periods, year: 2026, month: 12 });
  assert.equal(built.recon.netIncome, 2839941.35);
  assert.equal(built.recon.incomeSummaryAvailable, false);
  assert.equal(plIncomeSummaryUnavailable(built.recon), true);
  assert.equal(built.recon.status, "incomplete");
  assert.equal(built.recon.label, PL_INCOME_SUMMARY_UNAVAILABLE);
  assert.equal(built.recon.note, PL_INCOME_SUMMARY_UNAVAILABLE);
  assert.equal(built.recon.label, built.recon.note);
  const comparison = formatPlReconComparison(built.recon);
  const strip = formatPlReconAdminStrip(built.recon);
  assert.equal(comparison, PL_INCOME_SUMMARY_UNAVAILABLE);
  assert.equal(strip, PL_INCOME_SUMMARY_UNAVAILABLE);
  assert.equal(built.recon.incomeSummary, null);
  assert.equal(built.recon.difference, null);
  assert.equal(built.recon.differencePct, null);
  assert.equal(fmtAcct(built.recon.incomeSummary), "—");
  assert.doesNotMatch(comparison, /\$/);
  assert.doesNotMatch(comparison, /%/);
  assert.doesNotMatch(comparison, /\$0\.00/);
  assert.doesNotMatch(comparison, /0\.0%/);
  assert.doesNotMatch(strip, /\$2,839,941\.35/);
  assert.doesNotMatch(strip, /net income/);
  assert.doesNotMatch(strip, /difference/);
  const pdf = buildStatementPdf(built).toString("latin1");
  assert.match(pdf, /Income Summary unavailable, reconciliation not performed/);
  assert.doesNotMatch(pdf, /vs Income Summary/);
  const exportNote = built.asOf.label + " · " + built.recon.label;
  assert.equal(exportNote.indexOf(PL_INCOME_SUMMARY_UNAVAILABLE) >= 0, true);
  assert.doesNotMatch(exportNote, /\$0\.00/);
});

test("P&L recon keeps a nonzero difference when Income Summary is present", function () {
  const periods = [
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 12, amount: 100, endBal: 100 }),
    period({ glNum: "5000", groupCode: "COS", statement: "IS", period: 12, amount: 40, endBal: 40 }),
    period({ glNum: "3900", groupCode: "IS", statement: "BS", period: 12, amount: 50, endBal: 50 }),
  ];
  const built = buildStatement({ kind: "pl", periods: periods, year: 2026, month: 12 });
  assert.equal(built.recon.incomeSummaryAvailable, true);
  assert.equal(plIncomeSummaryUnavailable(built.recon), false);
  assert.equal(built.recon.netIncome, 60);
  assert.equal(built.recon.incomeSummary, 50);
  assert.equal(built.recon.difference, 10);
  assert.equal(built.recon.status, "review_required");
  assert.equal(built.recon.label, "REVIEW REQUIRED");
  const comparison = formatPlReconComparison(built.recon);
  const strip = formatPlReconAdminStrip(built.recon);
  assert.match(comparison, /net income \$60\.00 vs Income Summary \$50\.00/);
  assert.match(comparison, /difference \$10\.00/);
  assert.match(strip, /^Admin: /);
  assert.doesNotMatch(comparison, /unavailable/i);
});

test("P&L recon keeps a zero difference when Income Summary is present and ties", function () {
  const periods = [
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 12, amount: 100, endBal: 100 }),
    period({ glNum: "5000", groupCode: "COS", statement: "IS", period: 12, amount: 40, endBal: 40 }),
    period({ glNum: "3900", groupCode: "IS", statement: "BS", period: 12, amount: 60, endBal: 60 }),
  ];
  const built = buildStatement({ kind: "pl", periods: periods, year: 2026, month: 12 });
  assert.equal(built.recon.incomeSummaryAvailable, true);
  assert.equal(built.recon.netIncome, 60);
  assert.equal(built.recon.incomeSummary, 60);
  assert.equal(built.recon.difference, 0);
  assert.equal(built.recon.differencePct, 0);
  assert.equal(built.recon.status, "reconciled");
  const comparison = formatPlReconComparison(built.recon);
  assert.match(comparison, /net income \$60\.00 vs Income Summary \$60\.00/);
  assert.match(comparison, /difference \$0\.00 \(0\.0%\)/);
  assert.equal(formatPlReconAdminStrip(built.recon).indexOf("Admin: ") === 0, true);
});

test("long PDF header wraps the recon line instead of clipping it", function () {
  const periods = [
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 9, amount: 100, endBal: 100 }),
  ];
  const built = buildStatement({
    kind: "pl",
    periods: periods,
    year: 2026,
    month: 9,
    columnLayout: "trailing",
    layoutName: "Saved tenant layout with a very long name that must wrap",
    savedLayout: true,
  });
  const pdf = buildStatementPdf(built).toString("latin1");
  assert.match(pdf, /Income Summary unavailable/);
  assert.match(pdf, /reconciliation not performed/);
  assert.match(pdf, /Last 12 months/);
  assert.doesNotMatch(pdf, /Income Summary unavail\.\.\./);
});

test("annotateMappingRows does not treat a null Income Summary as $0 when scoring reconciling groups", function () {
  const periods = [
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 12, amount: 100, endBal: 100 }),
  ];
  const built = buildStatement({ kind: "pl", periods: periods, year: 2026, month: 12 });
  assert.equal(built.recon.incomeSummaryAvailable, false);
  assert.equal(built.recon.incomeSummary, null);
  assert.equal(built.recon.netIncome, 100);
  const catalog = annotateMappingRows(mappingCatalog(periods, "pl", { groups: {}, accounts: {} }), built);
  const psi = catalog.find(function (row) {
    return row.glNum === "4000";
  });
  assert.ok(psi);
  assert.equal(psi && psi.issue, "");
  assert.equal(psi && psi.issueLabel, "");
});

test("annotateMappingRows still flags a group that explains a real Income Summary gap", function () {
  const periods = [
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 12, amount: 100, endBal: 100 }),
    period({ glNum: "5000", groupCode: "COS", statement: "IS", period: 12, amount: 40, endBal: 40 }),
    period({ glNum: "5099", groupCode: "OTHCOGS", statement: "IS", period: 12, amount: 6.229, endBal: 6.229 }),
    period({ glNum: "3900", groupCode: "IS", statement: "BS", period: 12, amount: 60, endBal: 60 }),
  ];
  const mapping = { groups: { OTHCOGS: "cogs" }, accounts: {} };
  const built = buildStatement({
    kind: "pl",
    periods: periods,
    year: 2026,
    month: 12,
    mapping: mapping,
  });
  assert.equal(built.recon.incomeSummaryAvailable, true);
  assert.equal(built.recon.status, "review_required");
  const catalog = annotateMappingRows(mappingCatalog(periods, "pl", mapping), built);
  const oth = catalog.find(function (row) {
    return row.glNum === "5099";
  });
  assert.equal(oth && oth.issue, "reconciling");
  assert.equal(oth && oth.issueLabel, "Explains Income Summary gap");
});

test("empty Balance Sheet recon ships null Income Summary fields, not numeric 0s", function () {
  const built = buildStatement({ kind: "bs", periods: [], year: 2026, month: 12 });
  assert.equal(built.recon.status, "incomplete");
  assert.equal(built.recon.note, "No balance-sheet activity for this period.");
  assert.equal(built.recon.incomeSummaryAvailable, false);
  assert.equal(built.recon.netIncome, 0);
  assert.equal(built.recon.incomeSummary, null);
  assert.equal(built.recon.difference, null);
  assert.equal(built.recon.differencePct, null);
  assert.equal(fmtAcct(built.recon.incomeSummary), "—");
  assert.notEqual(fmtAcct(built.recon.incomeSummary), "$0.00");
});

test("PDF header height grows with wrap lines so the header rule stays above the body", function () {
  const src = readFileSync(new URL("./glStatementPdf.ts", import.meta.url), "utf8");
  assert.equal(src.indexOf("BASE_HEADER_H = 78") >= 0, true);
  assert.equal(src.indexOf("const HEADER_H = 78") >= 0, false);
  assert.equal(src.indexOf("Math.max(0, metaLineCount - 2)") >= 0, true);
  const two = statementPdfHeaderLayout("Sep 2026 (to date)  ·  Default P&L  ·  RECONCILED");
  assert.ok(two.lines.length <= 2);
  assert.equal(two.headerH, 78);
  assert.ok(two.ruleY - two.contentTop >= 28);
  const words: string[] = [];
  for (let i = 0; i < 80; i++) words.push("metaline" + i);
  const four = statementPdfHeaderLayout(words.join(" "));
  assert.ok(four.lines.length >= 4, "fixture must wrap to 4+ meta lines");
  assert.equal(four.headerH, 78 + (four.lines.length - 2) * 10);
  assert.ok(four.ruleY > four.contentTop);
  assert.ok(four.ruleY - four.contentTop >= 28);
});

test("P&L recon treats a present Income Summary with a zero balance as a real compare, not absent", function () {
  const periods = [
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 12, amount: 100, endBal: 100 }),
    period({ glNum: "5000", groupCode: "COS", statement: "IS", period: 12, amount: 40, endBal: 40 }),
    period({ glNum: "3900", groupCode: "IS", statement: "BS", period: 12, amount: 0, endBal: 0 }),
  ];
  const built = buildStatement({ kind: "pl", periods: periods, year: 2026, month: 12 });
  assert.equal(built.recon.incomeSummaryAvailable, true);
  assert.equal(plIncomeSummaryUnavailable(built.recon), false);
  assert.equal(built.recon.netIncome, 60);
  assert.equal(built.recon.incomeSummary, 0);
  assert.equal(built.recon.difference, 60);
  assert.equal(built.recon.status, "review_required");
  assert.notEqual(built.recon.label, PL_INCOME_SUMMARY_UNAVAILABLE);
  const comparison = formatPlReconComparison(built.recon);
  assert.match(comparison, /net income \$60\.00 vs Income Summary \$0\.00/);
  assert.match(comparison, /difference \$60\.00/);
  assert.doesNotMatch(comparison, /unavailable/i);
});
