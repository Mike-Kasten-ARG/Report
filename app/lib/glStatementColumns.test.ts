import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { join } from "node:path";
import {
  parseGlPeriodBalance,
  periodsFromGlBalanceRows,
  type GlBalanceSourceRow,
  type GlPeriod,
} from "./glLib";
import {
  buildStatement,
  filterDrillMonths,
  last12FiscalSlots,
  parsePlColumnLayout,
  parsePlShowBudgets,
  resolvePlShowBudgets,
  PL_INCOME_SUMMARY_UNAVAILABLE,
  statementColumnsFor,
  statementExportColumns,
  statementExportRows,
  STATEMENT_MONEY_COLUMNS,
  PL_TRAILING_COLUMNS,
} from "./glStatement";
import { buildStatementPdf } from "./glStatementPdf";
import {
  columnFiscalSlots,
  missingPriorBanner,
  missingPriorFiscalSlots,
  missingSlotAmount,
  neededPriorFiscalSlots,
  shouldShowMissingPriorBanner,
} from "./glStatementColumns";

function period(
  partial: Partial<GlPeriod> & { glNum: string; groupCode: string; statement: "IS" | "BS" | "Other" }
): GlPeriod {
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

function fillYear(
  fy: string,
  year: number,
  through: number,
  sales: number,
  cos: number
): GlPeriod[] {
  const rows: GlPeriod[] = [];
  let salesYtd = 0;
  let cosYtd = 0;
  let niYtd = 0;
  for (let p = 1; p <= through; p++) {
    salesYtd += sales;
    cosYtd += cos;
    niYtd += sales - cos;
    const end = year + "-" + String(p).padStart(2, "0") + "-28";
    rows.push(
      period({
        glNum: "4000",
        groupCode: "PSI",
        statement: "IS",
        fiscalYear: fy,
        period: p,
        endDate: end,
        amount: sales,
        endBal: salesYtd,
      })
    );
    rows.push(
      period({
        glNum: "5000",
        groupCode: "COS",
        statement: "IS",
        fiscalYear: fy,
        period: p,
        endDate: end,
        amount: cos,
        endBal: cosYtd,
      })
    );
    rows.push(
      period({
        glNum: "3900",
        groupCode: "IS",
        statement: "BS",
        fiscalYear: fy,
        period: p,
        endDate: end,
        amount: sales - cos,
        endBal: niYtd,
      })
    );
  }
  return rows;
}

function ni(built: ReturnType<typeof buildStatement>) {
  const row = built.lines.find(function (line) {
    return line.id === "net-income";
  });
  return row ? row.money : null;
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

test("default P&L column layout stays standard Actual/YTD/Prior/Budget", function () {
  assert.equal(parsePlColumnLayout(""), "standard");
  assert.equal(parsePlColumnLayout("standard"), "standard");
  assert.equal(parsePlColumnLayout("trailing"), "trailing");
  const keys = statementColumnsFor({ kind: "pl" }).map(function (col) {
    return col.key;
  });
  assert.deepEqual(
    keys,
    STATEMENT_MONEY_COLUMNS.map(function (col) {
      return col.key;
    })
  );
  assert.equal(statementColumnsFor({ kind: "pl", columnLayout: "standard" }), STATEMENT_MONEY_COLUMNS);
  assert.equal(statementColumnsFor({ kind: "bs", columnLayout: "trailing" }), STATEMENT_MONEY_COLUMNS);
  assert.deepEqual(
    statementColumnsFor({ kind: "pl", columnLayout: "trailing" }).map(function (col) {
      return col.label;
    }),
    ["Month", "YTD", "Prior YTD", "Last 12 months"]
  );
  assert.deepEqual(
    PL_TRAILING_COLUMNS.map(function (col) {
      return col.key;
    }),
    ["current", "ytd", "priorYear", "last12"]
  );
});

test("P&L With budgets / Without budgets toggles Budget / Var columns", function () {
  assert.equal(parsePlShowBudgets(""), null);
  assert.equal(parsePlShowBudgets("1"), true);
  assert.equal(parsePlShowBudgets("with"), true);
  assert.equal(parsePlShowBudgets("0"), false);
  assert.equal(parsePlShowBudgets("without"), false);
  assert.equal(resolvePlShowBudgets({ kind: "pl", columnLayout: "standard" }), true);
  assert.equal(resolvePlShowBudgets({ kind: "pl", columnLayout: "trailing" }), false);
  assert.equal(resolvePlShowBudgets({ kind: "pl", columnLayout: "trailing", budgetsParam: "1" }), true);
  assert.equal(resolvePlShowBudgets({ kind: "pl", columnLayout: "standard", budgetsParam: "0" }), false);
  assert.equal(resolvePlShowBudgets({ kind: "bs", columnLayout: "trailing", budgetsParam: "0" }), false);
  assert.deepEqual(
    statementColumnsFor({ kind: "pl", columnLayout: "standard", showBudgets: false }).map(function (col) {
      return col.key;
    }),
    ["current", "ytd", "priorYear", "variance", "variancePct"]
  );
  assert.deepEqual(
    statementColumnsFor({ kind: "pl", columnLayout: "trailing", showBudgets: true }).map(function (col) {
      return col.key;
    }),
    ["current", "ytd", "priorYear", "last12", "budget", "vsBudget", "vsBudgetPct"]
  );
  const periods = fillYear("26", 2026, 9, 20, 5);
  const withBudgets = buildStatement({
    kind: "pl",
    periods: periods,
    year: 2026,
    month: 9,
    budgetLines: [{ glNum: "4000", groupCode: "PSI", period: 9, amount: 18 }],
    showBudgets: true,
  });
  assert.equal(withBudgets.showBudgets, true);
  const sales = withBudgets.lines.find(function (row) {
    return row.id === "sales-product";
  });
  assert.equal(sales && sales.money.budget, 18);
  assert.ok(statementColumnsFor(withBudgets).some(function (col) {
    return col.key === "budget";
  }));
  const without = buildStatement({
    kind: "pl",
    periods: periods,
    year: 2026,
    month: 9,
    budgetLines: [{ glNum: "4000", groupCode: "PSI", period: 9, amount: 18 }],
    showBudgets: false,
  });
  assert.equal(without.showBudgets, false);
  assert.equal(
    statementColumnsFor(without).some(function (col) {
      return col.key === "budget";
    }),
    false
  );
  const withoutSales = without.lines.find(function (row) {
    return row.id === "sales-product";
  });
  assert.equal(withoutSales && withoutSales.money.budget, 18);
  const trailingWith = buildStatement({
    kind: "pl",
    periods: periods,
    year: 2026,
    month: 9,
    columnLayout: "trailing",
    showBudgets: true,
    budgetLines: [{ glNum: "4000", groupCode: "PSI", period: 9, amount: 18 }],
  });
  assert.equal(trailingWith.showBudgets, true);
  assert.deepEqual(
    statementColumnsFor(trailingWith).map(function (col) {
      return col.label;
    }),
    ["Month", "YTD", "Prior YTD", "Last 12 months", "Budget", "Var $", "Var %"]
  );
  const trailingPdf = buildStatementPdf(trailingWith).toString("latin1");
  assert.match(trailingPdf, /Last 12 months/);
  assert.match(trailingPdf, /Budget/);
  const withoutPdf = buildStatementPdf(without).toString("latin1");
  assert.doesNotMatch(withoutPdf, /vs Bud/);
  const exportKeys = statementExportColumns(without).map(function (col) {
    return col.key;
  });
  assert.equal(exportKeys.indexOf("budget") >= 0, false);
  assert.equal(exportKeys.indexOf("current") >= 0, true);
});

test("last 12 fiscal slots cross the FY boundary and cover P01 and P12", function () {
  const p09 = last12FiscalSlots(2026, 9);
  assert.equal(p09.length, 12);
  assert.deepEqual(p09[0], { year: 2025, period: 10 });
  assert.deepEqual(p09[2], { year: 2025, period: 12 });
  assert.deepEqual(p09[3], { year: 2026, period: 1 });
  assert.deepEqual(p09[11], { year: 2026, period: 9 });
  const p01 = last12FiscalSlots(2026, 1);
  assert.deepEqual(p01[0], { year: 2025, period: 2 });
  assert.deepEqual(p01[10], { year: 2025, period: 12 });
  assert.deepEqual(p01[11], { year: 2026, period: 1 });
  const p12 = last12FiscalSlots(2026, 12);
  assert.deepEqual(p12[0], { year: 2026, period: 1 });
  assert.deepEqual(p12[11], { year: 2026, period: 12 });
  assert.equal(
    p12.every(function (slot) {
      return slot.year === 2026;
    }),
    true
  );
});

test("P&L trailing columns: leftover-IS math when catch-all rows are supplied to the builder", function () {
  const periods = fillYear("25", 2025, 12, 10, 4).concat(fillYear("26", 2026, 12, 20, 5));
  const p09 = buildStatement({ kind: "pl", periods: periods, year: 2026, month: 9, columnLayout: "trailing" });
  assert.equal(p09.columnLayout, "trailing");
  const money = ni(p09);
  assert.ok(money);
  assert.equal(money && money.current, 15);
  assert.equal(money && money.ytd, 135);
  assert.equal(money && money.priorYear, 54);
  assert.equal(money && money.last12, 153);
  assert.ok(p09.columnTies);
  assert.equal(p09.columnTies && p09.columnTies.current.netIncome, 15);
  assert.equal(p09.columnTies && p09.columnTies.current.incomeSummary, 15);
  assert.equal(p09.columnTies && p09.columnTies.ytd.netIncome, 135);
  assert.equal(p09.columnTies && p09.columnTies.ytd.incomeSummary, 135);
  assert.equal(p09.columnTies && p09.columnTies.priorYear.netIncome, 54);
  assert.equal(p09.columnTies && p09.columnTies.priorYear.incomeSummary, 54);
  assert.equal(p09.columnTies && p09.columnTies.last12.netIncome, 153);
  assert.equal(p09.columnTies && p09.columnTies.last12.incomeSummary, 153);
  assert.equal(p09.columnTies && p09.columnTies.current.difference, 0);
  assert.equal(p09.columnTies && p09.columnTies.ytd.difference, 0);
  assert.equal(p09.columnTies && p09.columnTies.priorYear.difference, 0);
  assert.equal(p09.columnTies && p09.columnTies.last12.difference, 0);
  assert.equal(p09.recon.netIncome, 135);
  assert.equal(p09.recon.incomeSummary, 135);

  const p01 = buildStatement({ kind: "pl", periods: periods, year: 2026, month: 1 });
  const m01 = ni(p01);
  assert.equal(m01 && m01.current, 15);
  assert.equal(m01 && m01.ytd, 15);
  assert.equal(m01 && m01.priorYear, 6);
  assert.equal(m01 && m01.last12, 81);
  assert.equal(p01.columnTies && p01.columnTies.last12.incomeSummary, 81);
  assert.equal(p01.columnTies && p01.columnTies.last12.difference, 0);

  const p12 = buildStatement({ kind: "pl", periods: periods, year: 2026, month: 12 });
  const m12 = ni(p12);
  assert.equal(m12 && m12.current, 15);
  assert.equal(m12 && m12.ytd, 180);
  assert.equal(m12 && m12.priorYear, 72);
  assert.equal(m12 && m12.last12, 180);
  assert.equal(p12.columnTies && p12.columnTies.last12.incomeSummary, 180);
  assert.equal(p12.columnTies && p12.columnTies.ytd.difference, 0);
});

test("NULL prior-period Income Summary does not feed 0 into the month column tie", function () {
  const periods = fillYear("26", 2026, 9, 20, 5).filter(function (row) {
    return !(row.groupCode === "IS" && row.period === 8);
  });
  const built = buildStatement({ kind: "pl", periods: periods, year: 2026, month: 9, columnLayout: "trailing" });
  assert.equal(built.recon.incomeSummaryAvailable, true);
  assert.equal(built.columnTies && built.columnTies.ytd.incomeSummary, 135);
  assert.equal(built.columnTies && built.columnTies.current.incomeSummary, null);
  assert.equal(built.columnTies && built.columnTies.current.difference, null);
  assert.equal(built.columnTies && built.columnTies.priorYear.incomeSummary, 0);
  assert.equal(built.columnTies && built.columnTies.last12.incomeSummary, 135);
});

test("missing prior-year periods are 0 on Prior YTD and Last 12, consistently", function () {
  assert.equal(missingSlotAmount(), 0);
  const periods = fillYear("26", 2026, 9, 20, 5);
  const built = buildStatement({ kind: "pl", periods: periods, year: 2026, month: 9, columnLayout: "trailing" });
  const money = ni(built);
  assert.equal(money && money.current, 15);
  assert.equal(money && money.ytd, 135);
  assert.equal(money && money.priorYear, 0);
  assert.equal(money && money.last12, 135);
  assert.equal(built.columnTies && built.columnTies.priorYear.netIncome, 0);
  assert.equal(built.columnTies && built.columnTies.priorYear.incomeSummary, 0);
  assert.equal(built.columnTies && built.columnTies.last12.netIncome, 135);
  assert.equal(built.columnTies && built.columnTies.last12.incomeSummary, 135);
  const exportRow = statementExportRows(built).find(function (row) {
    return String(row.line).indexOf("Net income") >= 0 || String(row.line).indexOf("Net Income") >= 0;
  });
  assert.ok(exportRow);
  assert.equal(exportRow && exportRow.priorYear, 0);
  assert.equal(exportRow && exportRow.last12, 135);
  const cols = statementExportColumns(built).map(function (col) {
    return col.key;
  });
  assert.deepEqual(cols, ["line", "kind", "current", "ytd", "priorYear", "last12"]);
  assert.equal(built.missingPriorPeriods, true);
  assert.match(String(built.missingPriorBanner || ""), /Prior-year periods are missing/);
  assert.match(String(built.missingPriorBanner || ""), /FY 2025/);
  const standard = buildStatement({ kind: "pl", periods: periods, year: 2026, month: 9 });
  assert.equal(standard.columnLayout, "standard");
  const stdCols = statementExportColumns(standard).map(function (col) {
    return col.key;
  });
  assert.equal(stdCols.indexOf("last12") >= 0, false);
  assert.equal(stdCols.indexOf("budget") >= 0, true);
  assert.equal(ni(standard) && ni(standard)!.last12, 135);
  assert.equal(standard.missingPriorPeriods, undefined);
  assert.equal(standard.missingPriorBanner, null);
  const view = readFileSync(new URL("../components/GlStatementView.tsx", import.meta.url), "utf8");
  assert.equal(view.indexOf("gl-statement-missing-prior") >= 0, true);
  assert.equal(view.indexOf("shouldShowMissingPriorBanner") >= 0, true);
});

test("missing-prior banner is P&L trailing only; BS, CF, and default stay quiet", function () {
  const periods = fillYear("26", 2026, 9, 20, 5);
  const plTrailing = buildStatement({ kind: "pl", periods: periods, year: 2026, month: 9, columnLayout: "trailing" });
  const plStandard = buildStatement({ kind: "pl", periods: periods, year: 2026, month: 9 });
  const bsTrailing = buildStatement({ kind: "bs", periods: periods, year: 2026, month: 9, columnLayout: "trailing" });
  const bsStandard = buildStatement({ kind: "bs", periods: periods, year: 2026, month: 9 });
  assert.equal(plTrailing.missingPriorPeriods, true);
  assert.match(String(plTrailing.missingPriorBanner || ""), /Prior-year periods are missing/);
  assert.equal(
    shouldShowMissingPriorBanner({
      kind: "pl",
      columnLayout: plTrailing.columnLayout,
      banner: plTrailing.missingPriorBanner,
    }),
    true
  );
  assert.equal(plStandard.columnLayout, "standard");
  assert.equal(plStandard.missingPriorPeriods, undefined);
  assert.equal(plStandard.missingPriorBanner, null);
  assert.equal(
    shouldShowMissingPriorBanner({
      kind: "pl",
      columnLayout: plStandard.columnLayout,
      banner: plStandard.missingPriorBanner,
    }),
    false
  );
  assert.deepEqual(
    statementExportColumns(plStandard).map(function (col) {
      return col.key;
    }),
    ["line", "kind"].concat(
      STATEMENT_MONEY_COLUMNS.map(function (col) {
        return col.key;
      })
    )
  );
  assert.equal(statementExportColumns(plStandard).map(function (col) { return col.key; }).indexOf("last12") >= 0, false);
  assert.equal(bsTrailing.missingPriorPeriods, undefined);
  assert.equal(bsTrailing.missingPriorBanner, null);
  assert.equal(
    shouldShowMissingPriorBanner({
      kind: "bs",
      columnLayout: "trailing",
      banner: "Prior-year periods are missing (FY 2025 P01–P12). Prior YTD and Last 12 months treat those periods as $0.",
    }),
    false
  );
  assert.equal(bsStandard.missingPriorBanner, null);
  assert.equal(
    shouldShowMissingPriorBanner({
      kind: "cf",
      columnLayout: "trailing",
      banner: plTrailing.missingPriorBanner,
    }),
    false
  );
  const view = readFileSync(new URL("../components/GlStatementView.tsx", import.meta.url), "utf8");
  const cfPage = readFileSync(new URL("../gl-dash/cash-flow/page.tsx", import.meta.url), "utf8");
  const cfActivity = readFileSync(new URL("../gl-dash/cash-flow/activity/page.tsx", import.meta.url), "utf8");
  const bsPage = readFileSync(new URL("../gl-dash/statements/bs/page.tsx", import.meta.url), "utf8");
  assert.equal(view.indexOf('kind: kind') >= 0 && view.indexOf("shouldShowMissingPriorBanner") >= 0, true);
  assert.equal(cfPage.indexOf("gl-statement-missing-prior") >= 0, false);
  assert.equal(cfActivity.indexOf("gl-statement-missing-prior") >= 0, false);
  assert.equal(bsPage.indexOf("gl-statement-missing-prior") >= 0, false);
  assert.equal(bsPage.indexOf('kind="bs"') >= 0, true);
  assert.equal(cfPage.indexOf('kind="cf"') >= 0, true);
});

test("trailing-layout drills keep only that column's fiscal range", function () {
  const months = [
    { year: 2025, period: 10, endDate: "2025-10-31", amount: 1, endBal: 1 },
    { year: 2025, period: 12, endDate: "2025-12-31", amount: 2, endBal: 3 },
    { year: 2026, period: 1, endDate: "2026-01-31", amount: 3, endBal: 3 },
    { year: 2026, period: 9, endDate: "2026-09-30", amount: 4, endBal: 15 },
    { year: 2026, period: 10, endDate: "2026-10-31", amount: 5, endBal: 20 },
  ];
  const asOf = { year: 2026, period: 9 };
  const month = filterDrillMonths(months, { kind: "pl", columnLayout: "trailing", col: "current", asOf: asOf });
  assert.deepEqual(
    month.map(function (row) {
      return row.year + "-" + row.period;
    }),
    ["2026-9"]
  );
  const ytd = filterDrillMonths(months, { kind: "pl", columnLayout: "trailing", col: "ytd", asOf: asOf });
  assert.deepEqual(
    ytd.map(function (row) {
      return row.year + "-" + row.period;
    }),
    ["2026-1", "2026-9"]
  );
  const prior = filterDrillMonths(months, { kind: "pl", columnLayout: "trailing", col: "priorYear", asOf: asOf });
  assert.deepEqual(
    prior.map(function (row) {
      return row.year + "-" + row.period;
    }),
    []
  );
  const last12 = filterDrillMonths(months, { kind: "pl", columnLayout: "trailing", col: "last12", asOf: asOf });
  assert.deepEqual(
    last12.map(function (row) {
      return row.year + "-" + row.period;
    }),
    ["2025-10", "2025-12", "2026-1", "2026-9"]
  );
  const standard = filterDrillMonths(months, { kind: "pl", columnLayout: "standard", col: "current", asOf: asOf });
  assert.equal(standard.length, months.length);
  assert.deepEqual(columnFiscalSlots("last12", { year: 2026, period: 1 })![0], { year: 2025, period: 2 });
});

test("yb FY2026 P09 trailing NI through the real loader path (no Income Summary concat)", function () {
  const raw = JSON.parse(
    readFileSync(join(process.cwd(), "app/lib/glFixtures/rows76-yb.json"), "utf8")
  ) as Array<Record<string, unknown>>;
  function sourceFrom76(row: Record<string, unknown>): GlBalanceSourceRow {
    const bals: Array<number | null> = [];
    for (let p = 1; p <= 12; p++) bals.push(parseGlPeriodBalance(row["p" + p]));
    return {
      tenantId: String(row.tenant_id || ""),
      glNum: String(row.gl_num || ""),
      glDesc: String(row.gl_desc || ""),
      groupCode: String(row.group_code || "Unknown"),
      groupDesc: String(row.group_desc || "Unknown"),
      reports: String(row.reports || ""),
      fiscalYear: String(row.fiscal_year || ""),
      fiscal01: row.fiscal01 == null ? null : String(row.fiscal01),
      suf: String(row.suf || ""),
      bals: bals,
    };
  }
  const loaded = periodsFromGlBalanceRows(raw.map(sourceFrom76), 2026, 2);
  const built = buildStatement({
    kind: "pl",
    periods: loaded.periods,
    year: 2026,
    month: 9,
    columnLayout: "trailing",
  });
  const money = ni(built);
  assert.equal(round2((money && money.current) || 0), -54707.16);
  assert.equal(round2((money && money.ytd) || 0), 1971839.21);
  assert.equal(round2((money && money.priorYear) || 0), 2202425.57);
  assert.equal(round2((money && money.last12) || 0), 2590193.52);
  // Real loader drops IS catch-all copies, so leftover IS is absent and recon is not performed.
  // Do not claim a per-column tie against Income Summary on this path.
  assert.equal(built.recon.incomeSummaryAvailable, false);
  assert.equal(built.recon.incomeSummary, null);
  assert.equal(built.recon.label, PL_INCOME_SUMMARY_UNAVAILABLE);
  assert.equal(round2(built.recon.netIncome), 1971839.21);
  assert.ok(built.columnTies);
  assert.equal(round2(built.columnTies!.ytd.netIncome), round2(built.recon.netIncome));
  assert.equal(built.columnTies!.ytd.incomeSummary, built.recon.incomeSummary);
  assert.equal(built.missingPriorPeriods, false);
  assert.equal(built.missingPriorBanner, null);
});

test("Excel and PDF exports follow the selected P&L column layout", function () {
  const periods = fillYear("26", 2026, 9, 20, 5);
  const trailing = buildStatement({ kind: "pl", periods: periods, year: 2026, month: 9, columnLayout: "trailing" });
  const pdf = buildStatementPdf(trailing).toString("latin1");
  assert.match(pdf, /Last 12 months/);
  assert.match(pdf, /Prior YTD/);
  assert.match(pdf, /Month/);
  assert.doesNotMatch(pdf, /vs Bud/);
  const standard = buildStatement({ kind: "pl", periods: periods, year: 2026, month: 9 });
  const stdPdf = buildStatementPdf(standard).toString("latin1");
  assert.match(stdPdf, /Budget/);
  assert.match(stdPdf, /vs PY/);
  const view = readFileSync(new URL("../components/GlStatementView.tsx", import.meta.url), "utf8");
  const load = readFileSync(new URL("./glStatementLoad.ts", import.meta.url), "utf8");
  const query = readFileSync(new URL("./useGlQuery.ts", import.meta.url), "utf8");
  const route = readFileSync(new URL("../api/gl/statements/route.ts", import.meta.url), "utf8");
  assert.equal(view.indexOf("gl-statement-col-layout") >= 0, true);
  assert.equal(view.indexOf("statementColumnsFor") >= 0, true);
  assert.equal(view.indexOf("void STATEMENT_MONEY_COLUMNS") >= 0, false);
  assert.equal(view.indexOf("statementColumnsFor({") >= 0, true);
  assert.equal(view.indexOf("gl-statement-budgets-with") >= 0, true);
  assert.equal(view.indexOf("gl-statement-budgets-without") >= 0, true);
  assert.equal(view.indexOf('params.set("budgets"') >= 0, true);
  assert.equal(view.indexOf('if (col && colLayout === "trailing") params.set("col"') >= 0, true);
  assert.equal(query.indexOf('if (col && colLayout === "trailing") params.set("col", col)') >= 0, true);
  assert.equal(query.indexOf('params.set("budgets", budgets)') >= 0, true);
  assert.equal(load.indexOf("colLayout") >= 0, true);
  assert.equal(load.indexOf("resolvePlShowBudgets") >= 0, true);
  assert.equal(load.indexOf("showBudgets") >= 0, true);
  assert.equal(load.indexOf('trailing ? col : null') >= 0, true);
  assert.equal(route.indexOf("statementExportColumns(built)") >= 0, true);
  const help = readFileSync(new URL("./help/bi/glDash.ts", import.meta.url), "utf8");
  assert.match(help, /With budgets \/ Without budgets/);
  assert.match(help, /click With budgets/);
  assert.deepEqual(
    neededPriorFiscalSlots({ year: 2026, period: 9 }).map(function (slot) {
      return slot.year + "-" + slot.period;
    }),
    ["2025-1", "2025-2", "2025-3", "2025-4", "2025-5", "2025-6", "2025-7", "2025-8", "2025-9", "2025-10", "2025-11", "2025-12"]
  );
  assert.deepEqual(
    missingPriorFiscalSlots([{ year: 2026, period: 9 }], { year: 2026, period: 9 }).map(function (slot) {
      return slot.period;
    }),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
  );
  assert.match(String(missingPriorBanner(missingPriorFiscalSlots([], { year: 2026, period: 9 }))), /FY 2025 P01–P12/);
});
