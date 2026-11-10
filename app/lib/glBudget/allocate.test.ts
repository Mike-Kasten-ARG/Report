import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import type { GlPeriod } from "../glLib";
import { buildStatement } from "../glStatement";
import { catalogReportingPeriods, reportingPeriodKey } from "../financial-reporting";
import {
  allocateAnnualAmount,
  allocateAnnualBudgetLines,
  budgetEmptyMessage,
  fiscalPeriodSlots,
  isAnnualBudgetLine,
  isAnnualPeriodToken,
  periodizeBudgetLines,
} from "./allocate";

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

test("fiscal period slots reuse Coder 1 reportingPeriodKey for P01–P12", function () {
  const slots = fiscalPeriodSlots(2026);
  assert.equal(slots.length, 12);
  assert.equal(slots[0].key, reportingPeriodKey(2026, 1));
  assert.equal(slots[0].key, "fy2026-p01");
  assert.equal(slots[11].key, "fy2026-p12");
  assert.equal(fiscalPeriodSlots(0).length, 0);
});

test("catalog overlay keeps Coder 1 keys and does not invent extra periods", function () {
  const catalog = catalogReportingPeriods([
    period({
      glNum: "4000",
      groupCode: "PSI",
      statement: "IS",
      fiscalYear: "26",
      period: 1,
      endDate: "2025-07-31",
      amount: 10,
    }),
    period({
      glNum: "4000",
      groupCode: "PSI",
      statement: "IS",
      fiscalYear: "26",
      period: 3,
      endDate: "2025-09-30",
      amount: 30,
    }),
  ]);
  const slots = fiscalPeriodSlots(2026, catalog);
  assert.equal(slots.length, 12);
  assert.equal(slots[0].key, "fy2026-p01");
  assert.equal(slots[2].key, "fy2026-p03");
  assert.equal(slots[1].key, reportingPeriodKey(2026, 2));
});

test("even split puts remainder cents on the last fiscal period", function () {
  const slots = fiscalPeriodSlots(2026);
  const even = allocateAnnualAmount(1200, slots);
  assert.equal(even.length, 12);
  assert.equal(even[0].amount, 100);
  assert.equal(even[11].amount, 100);
  let sum = 0;
  for (let i = 0; i < even.length; i++) sum += even[i].amount;
  assert.equal(sum, 1200);

  const ragged = allocateAnnualAmount(1000, slots);
  assert.equal(ragged[0].amount, 83.33);
  assert.equal(ragged[10].amount, 83.33);
  assert.equal(ragged[11].amount, 83.37);
  let raggedSum = 0;
  for (let i = 0; i < ragged.length; i++) raggedSum += ragged[i].amount;
  assert.ok(Math.abs(raggedSum - 1000) < 1e-9);
});

test("empty or zero annual does not invent silent $0 period lines", function () {
  const slots = fiscalPeriodSlots(2026);
  assert.deepEqual(allocateAnnualAmount(0, slots), []);
  assert.deepEqual(allocateAnnualAmount(Number.NaN, slots), []);
  assert.deepEqual(allocateAnnualAmount(0.001, slots), []);
  const empty = periodizeBudgetLines([{ glNum: "4000", groupCode: "PSI", amount: 0, grain: "annual" }], 2026);
  assert.equal(empty.lines.length, 0);
  assert.equal(empty.insufficient, true);
  assert.match(empty.reason, /blank, not \$0/);
});

test("negative annual keeps the sign and still ties to the year total", function () {
  const rows = allocateAnnualBudgetLines([{ glNum: "5000", groupCode: "COS", amount: -1200 }], 2026);
  assert.equal(rows.length, 12);
  assert.equal(rows[0].amount, -100);
  assert.equal(rows[0].periodKey, "fy2026-p01");
  let sum = 0;
  for (let i = 0; i < rows.length; i++) sum += rows[i].amount;
  assert.equal(sum, -1200);
});

test("periodize spreads annual grain and leaves period-grain lines alone", function () {
  assert.equal(isAnnualBudgetLine({ grain: "annual", period: 1 }), true);
  assert.equal(isAnnualBudgetLine({ period: 0 }), true);
  assert.equal(isAnnualBudgetLine({ period: 3 }), false);
  assert.equal(isAnnualPeriodToken("annual"), true);
  assert.equal(isAnnualPeriodToken("P3"), false);

  const got = periodizeBudgetLines(
    [
      { glNum: "4000", groupCode: "PSI", amount: 1200, grain: "annual" },
      { glNum: "6100", groupCode: "PAYROLL", period: 3, amount: 80 },
    ],
    2026
  );
  assert.equal(got.allocated, true);
  assert.equal(got.annualLineCount, 1);
  assert.equal(got.periodLineCount, 1);
  const sales = got.lines.filter(function (row) {
    return row.glNum === "4000";
  });
  assert.equal(sales.length, 12);
  assert.equal(sales[0].period, 1);
  assert.equal(sales[0].amount, 100);
  const payroll = got.lines.filter(function (row) {
    return row.glNum === "6100";
  });
  assert.equal(payroll.length, 1);
  assert.equal(payroll[0].period, 3);
  assert.equal(payroll[0].amount, 80);
});

test("period lines for the same account win over an annual row", function () {
  const got = periodizeBudgetLines(
    [
      { glNum: "4000", groupCode: "PSI", amount: 1200, grain: "annual" },
      { glNum: "4000", groupCode: "PSI", period: 1, amount: 50 },
      { glNum: "4000", groupCode: "PSI", period: 2, amount: 60 },
    ],
    2026
  );
  assert.equal(got.allocated, false);
  assert.equal(got.lines.length, 2);
  assert.equal(got.lines[0].amount + got.lines[1].amount, 110);
});

test("missing fiscal year is insufficient — no invented periods", function () {
  const got = periodizeBudgetLines([{ glNum: "4000", groupCode: "PSI", amount: 1200, grain: "annual" }], 0);
  assert.equal(got.insufficient, true);
  assert.equal(got.lines.length, 0);
  assert.equal(budgetEmptyMessage("empty"), "insufficient data");
  assert.equal(budgetEmptyMessage("insufficient", "FY2026 Operating"), "insufficient data");
});

test("P&L Actual / Budget / Var$ / Var% use allocated annual amounts through the as-of period", function () {
  const periods = [
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 3, fiscalYear: "26", amount: 110, endBal: 300, endDate: "2025-09-30" }),
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 2, fiscalYear: "26", amount: 90, endBal: 190, endDate: "2025-08-31" }),
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 1, fiscalYear: "26", amount: 80, endBal: 100, endDate: "2025-07-31" }),
  ];
  const built = buildStatement({
    kind: "pl",
    periods: periods,
    year: 2026,
    month: 3,
    budgetId: "bud-annual",
    budgetName: "FY2026 Operating",
    budgetLines: [{ glNum: "4000", groupCode: "PSI", period: 0, amount: 1200 }],
  });
  const sales = built.lines.find(function (row) {
    return row.id === "sales-product";
  });
  assert.ok(sales);
  assert.equal(sales.money.current, 110);
  assert.equal(sales.money.ytd, 280);
  assert.equal(sales.money.budget, 300);
  assert.equal(sales.money.vsBudget, -20);
  assert.ok(sales.money.vsBudgetPct != null && Math.abs(sales.money.vsBudgetPct - -20 / 300) < 1e-9);
  assert.equal(built.budget.state, "ok");
  assert.equal(built.budget.allocated, true);
});

test("P&L with no budget keeps Budget / Var blank instead of $0", function () {
  const periods = [
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 12, fiscalYear: "26", amount: 100, endBal: 1200 }),
  ];
  const built = buildStatement({ kind: "pl", periods: periods, year: 2026, month: 12 });
  const sales = built.lines.find(function (row) {
    return row.id === "sales-product";
  });
  assert.equal(sales && sales.money.budget, null);
  assert.equal(sales && sales.money.vsBudget, null);
  assert.equal(sales && sales.money.vsBudgetPct, null);
  assert.equal(built.budget.state, "empty");
  assert.equal(built.budget.message, "insufficient data");
});

test("named budget with no usable lines is insufficient, not a silent $0", function () {
  const periods = [
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 12, fiscalYear: "26", amount: 100, endBal: 1200 }),
  ];
  const built = buildStatement({
    kind: "pl",
    periods: periods,
    year: 2026,
    month: 12,
    budgetId: "bud-empty",
    budgetName: "FY2026 Operating",
    budgetLines: [{ glNum: "4000", groupCode: "PSI", period: 0, amount: 0 }],
  });
  const sales = built.lines.find(function (row) {
    return row.id === "sales-product";
  });
  assert.equal(sales && sales.money.budget, null);
  assert.equal(built.budget.state, "insufficient");
  assert.equal(built.budget.message, "insufficient data");
});

test("allocation module does not ALTER NTE_* and stays off the period barrel cycle", function () {
  const src = readFileSync(new URL("./allocate.ts", import.meta.url), "utf8");
  assert.equal(src.indexOf("ALTER") >= 0, false);
  assert.equal(src.indexOf("from \"../financial-reporting") >= 0, false);
  assert.equal(src.indexOf("reportingPeriodKey") >= 0, true);
  const barrel = readFileSync(new URL("./index.ts", import.meta.url), "utf8");
  assert.equal(barrel.indexOf("periodizeBudgetLines") >= 0, true);
  assert.equal(barrel.indexOf("allocateAnnualAmount") >= 0, true);
  const view = readFileSync(new URL("../../components/GlStatementView.tsx", import.meta.url), "utf8");
  assert.equal(view.indexOf("gl-statement-budget-empty") >= 0, true);
  assert.equal(view.indexOf("PL_ACTUAL_BUDGET_COLUMNS") >= 0, true);
  assert.equal(view.indexOf("fmtAcct") >= 0, true);
  assert.equal(view.indexOf("fmtPct") >= 0, true);
});
