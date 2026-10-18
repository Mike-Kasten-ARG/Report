import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { buildCashFlowStatement } from "./glCashFlow";
import type { GlPeriod } from "./glLib";
import { buildStatement } from "./glStatement";
import { emptyBudgetScope } from "./glBudget/prefs";
import type { GlBudgetHeader, GlBudgetLineActual } from "./glBudget/types";
import {
  buildPackageBudgetComparison,
  emptyPackageBudgetComparison,
  packageBudgetMissingMessage,
  packageBudgetNotFoundMessage,
  pickPackageBudget,
  rollupBudgetYtd,
} from "./glStatementPackageBudget";
import { statementPackageFilename } from "./glStatementPackage";
import { buildStatementPackageXlsx, statementPackageWorkbookSheets } from "./glStatementPackageXlsx";
import { buildStatementPackagePdf } from "./glStatementPdf";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

function header(partial: Partial<GlBudgetHeader> & { id: string; name: string }): GlBudgetHeader {
  return {
    id: partial.id,
    tenantId: partial.tenantId || "t1",
    name: partial.name,
    fiscalYear: partial.fiscalYear || "2026",
    status: partial.status || "draft",
    createdAt: partial.createdAt || "2026-01-01T00:00:00.000Z",
    updatedAt: partial.updatedAt || partial.createdAt || "2026-01-01T00:00:00.000Z",
    lineCount: partial.lineCount == null ? 1 : partial.lineCount,
    totalAmount: partial.totalAmount == null ? 100 : partial.totalAmount,
    versionKind: partial.versionKind || "original",
    scope: partial.scope || emptyBudgetScope(partial.tenantId || "t1"),
  };
}

function line(partial: Partial<GlBudgetLineActual> & { id: string; amount: number; actual: number }): GlBudgetLineActual {
  const variance = partial.actual - partial.amount;
  return {
    id: partial.id,
    budgetId: partial.budgetId || "b1",
    tenantId: partial.tenantId || "t1",
    glNum: partial.glNum || "4000",
    groupCode: partial.groupCode || "PSI",
    glDesc: partial.glDesc || "Product sales",
    period: partial.period == null ? 12 : partial.period,
    amount: partial.amount,
    actual: partial.actual,
    variance: variance,
    variancePct: partial.amount ? variance / Math.abs(partial.amount) : partial.actual ? 1 : null,
    periodLabel: partial.periodLabel || "P" + (partial.period == null ? 12 : partial.period),
  };
}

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

function samplePeriods(): GlPeriod[] {
  return [
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", period: 12, fiscalYear: "25", endDate: "2025-12-31", endBal: 80, amount: 5 }),
    period({ glNum: "2000", groupCode: "B AP", statement: "BS", period: 12, fiscalYear: "25", endDate: "2025-12-31", endBal: 80, amount: 2 }),
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 12, fiscalYear: "25", endDate: "2025-12-31", amount: 90, endBal: 1000 }),
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", period: 12, fiscalYear: "26", endDate: "2026-12-31", endBal: 150, amount: 10 }),
    period({ glNum: "2000", groupCode: "B AP", statement: "BS", period: 12, fiscalYear: "26", endDate: "2026-12-31", endBal: 150, amount: 1 }),
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 12, fiscalYear: "26", endDate: "2026-12-31", amount: 100, endBal: 1200 }),
    period({ glNum: "5000", groupCode: "COS", statement: "IS", period: 12, fiscalYear: "26", endDate: "2026-12-31", amount: 40, endBal: 400 }),
  ];
}

function sampleStatements() {
  const periods = samplePeriods();
  return {
    pl: buildStatement({ kind: "pl", periods: periods, year: 2026, month: 12, layoutName: "Ask Mike P&L", savedLayout: true }),
    bs: buildStatement({ kind: "bs", periods: periods, year: 2026, month: 12, layoutName: "Ask Mike Balance Sheet" }),
    cashFlow: buildCashFlowStatement(periods, 2026, 12)!,
  };
}

test("package budget picker prefers the active version and honors budgetId", function () {
  const draft = header({ id: "b-draft", name: "FY26 Draft", status: "draft", updatedAt: "2026-02-01T00:00:00.000Z" });
  const active = header({ id: "b-active", name: "FY26 Board", status: "active", updatedAt: "2026-01-15T00:00:00.000Z" });
  const otherYear = header({ id: "b-25", name: "FY25", fiscalYear: "2025", status: "active" });
  const picked = pickPackageBudget([draft, active, otherYear], 2026, null);
  assert.equal(picked.selected && picked.selected.id, "b-active");
  assert.equal(picked.versions.length, 2);
  const requested = pickPackageBudget([draft, active, otherYear], 2026, "b-draft");
  assert.equal(requested.selected && requested.selected.id, "b-draft");
  const missing = pickPackageBudget([draft, active], 2026, "nope");
  assert.equal(missing.selected, null);
  assert.equal(missing.reason, packageBudgetNotFoundMessage("nope", 2026));
  const none = pickPackageBudget([otherYear], 2026, null);
  assert.equal(none.selected, null);
  assert.match(none.reason || "", /No stored budget/);
  assert.doesNotMatch(none.reason || "", /\$125000|invented 4000/);
});

test("budget comparison uses stored actual vs budget and does not invent missing plans", function () {
  const selected = header({ id: "b1", name: "FY26 Operating", status: "active" });
  const lines = [
    line({ id: "l1", amount: 80, actual: 100, period: 11, glNum: "4000" }),
    line({ id: "l2", amount: 90, actual: 100, period: 12, glNum: "4000" }),
    line({ id: "l3", amount: 40, actual: 40, period: 12, glNum: "5000", groupCode: "COS", glDesc: "Cost of sales" }),
  ];
  const cmp = buildPackageBudgetComparison({
    year: 2026,
    month: 12,
    selected: selected,
    versions: [selected, header({ id: "b2", name: "FY26 Stretch", status: "draft" })],
    lines: lines,
  });
  assert.equal(cmp.hasBudget, true);
  assert.equal(cmp.emptyReason, null);
  assert.equal(cmp.periodRows.length, 2);
  assert.equal(cmp.periodTotals.budget, 130);
  assert.equal(cmp.periodTotals.actual, 140);
  assert.equal(cmp.periodTotals.variance, 10);
  const ytd = rollupBudgetYtd(lines, 12);
  assert.equal(ytd.length, 2);
  const sales = ytd.filter(function (row) {
    return row.glNum === "4000";
  })[0];
  assert.equal(sales.budget, 170);
  assert.equal(sales.actual, 200);
  const empty = emptyPackageBudgetComparison(2026, 12, packageBudgetMissingMessage(2026, 12));
  assert.equal(empty.hasBudget, false);
  assert.equal(empty.periodRows.length, 0);
  assert.equal(empty.ytdRows.length, 0);
  assert.equal(empty.emptyReason, "insufficient data");
});

test("PDF package includes Actual vs Budget or a clear empty page", function () {
  const pack = sampleStatements();
  const empty = emptyPackageBudgetComparison(2026, 12, packageBudgetMissingMessage(2026, 12));
  const emptyPdf = buildStatementPackagePdf({
    pl: pack.pl,
    bs: pack.bs,
    cashFlow: pack.cashFlow,
    tenantName: "Demo Co",
    companyTag: "demo",
    generatedAt: "2026-09-19",
    budgetComparison: empty,
  });
  const emptyText = emptyPdf.toString("latin1");
  assert.equal(emptyText.slice(0, 8), "%PDF-1.4");
  assert.ok(emptyText.indexOf("BUDGET COMPARISON") >= 0);
  assert.ok(emptyText.indexOf("insufficient data") >= 0);
  assert.ok(emptyText.indexOf("not invented") >= 0);
  assert.ok(emptyText.indexOf("PROFIT") >= 0);

  const cmp = buildPackageBudgetComparison({
    year: 2026,
    month: 12,
    selected: header({ id: "b1", name: "FY26 Operating", status: "active" }),
    versions: [header({ id: "b1", name: "FY26 Operating", status: "active" })],
    lines: [line({ id: "l2", amount: 90, actual: 100, period: 12, glDesc: "Product sales" })],
  });
  const pdf = buildStatementPackagePdf({
    pl: pack.pl,
    bs: pack.bs,
    cashFlow: pack.cashFlow,
    tenantName: "Demo Co",
    companyTag: "demo",
    generatedAt: "2026-09-19",
    budgetComparison: cmp,
  });
  const text = pdf.toString("latin1");
  assert.ok(text.indexOf("BUDGET COMPARISON") >= 0);
  assert.ok(text.indexOf("FY26 Operating") >= 0);
  assert.ok(text.indexOf("Actual") >= 0);
  assert.ok(text.indexOf("Product sales") >= 0);
  assert.equal(text.indexOf("125000.00 invented"), -1);
});

test("Excel package has statement sheets plus Actual vs Budget and versions", function () {
  const pack = sampleStatements();
  const cmp = buildPackageBudgetComparison({
    year: 2026,
    month: 12,
    selected: header({ id: "b1", name: "FY26 Operating", status: "active" }),
    versions: [
      header({ id: "b1", name: "FY26 Operating", status: "active" }),
      header({ id: "b2", name: "FY26 Stretch", status: "draft" }),
    ],
    lines: [line({ id: "l2", amount: 90, actual: 110, period: 12, glDesc: "Product sales" })],
  });
  const sheets = statementPackageWorkbookSheets({
    pl: pack.pl,
    bs: pack.bs,
    cashFlow: pack.cashFlow,
    budget: cmp,
    tenantName: "Demo Co",
    companyTag: "demo",
    generatedAt: "2026-09-19",
  });
  const names = sheets.map(function (sheet) {
    return sheet.sheetName;
  });
  assert.deepEqual(names, [
    "Cover",
    "Profit & Loss",
    "Balance Sheet",
    "Cash Flow",
    "Budget vs Actual",
    "Budget YTD",
    "Budget versions",
  ]);
  const budgetSheet = sheets[4];
  assert.equal(budgetSheet.rows[0].actual, 110);
  assert.equal(budgetSheet.rows[0].budget, 90);
  assert.equal(budgetSheet.rows[0].variance, 20);
  assert.equal(sheets[6].rows.length, 2);
  const xlsx = buildStatementPackageXlsx({
    pl: pack.pl,
    bs: pack.bs,
    cashFlow: pack.cashFlow,
    budget: cmp,
    tenantName: "Demo Co",
  });
  assert.equal(xlsx.slice(0, 2).toString("utf8"), "PK");
  const xml = xlsx.toString("utf8");
  assert.ok(xml.indexOf("Budget vs Actual") >= 0);
  assert.ok(xml.indexOf("FY26 Operating") >= 0);
  assert.ok(xml.indexOf("Product sales") >= 0);
  assert.equal(statementPackageFilename(pack.pl.asOf, "xlsx"), "financial-statements-FY2026-P12.xlsx");

  const emptySheets = statementPackageWorkbookSheets({
    pl: pack.pl,
    bs: pack.bs,
    cashFlow: pack.cashFlow,
    budget: emptyPackageBudgetComparison(2026, 12, packageBudgetMissingMessage(2026, 12)),
    tenantName: "Demo Co",
  });
  assert.match(String(emptySheets[4].rows[0].glDesc), /insufficient data/);
  assert.equal(emptySheets[4].rows[0].actual, "");
  assert.equal(emptySheets[4].rows[0].budget, "");
});

test("package route and help stay on the #286 compositor without NTE ALTER", function () {
  const route = read("app/api/gl/statements/package/route.ts");
  const help = read("app/lib/help/bi/glDash.ts");
  const load = read("app/lib/glStatementPackageBudget.ts");
  assert.match(route, /loadStatementPackageBudget/);
  assert.match(route, /buildStatementPackageXlsx/);
  assert.match(route, /budgetComparison/);
  assert.match(help, /Actual vs Budget/);
  assert.match(help, /not invented/);
  assert.match(load, /attachActuals/);
  assert.match(load, /listGlBudgets/);
  assert.doesNotMatch(route, /ALTER TABLE/);
  assert.doesNotMatch(load, /ALTER TABLE/);
  assert.doesNotMatch(route, /nte_/);
  assert.doesNotMatch(load, /NTE_/);
});
