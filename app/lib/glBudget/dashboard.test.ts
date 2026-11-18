import test from "node:test";
import assert from "node:assert/strict";
import {
  budgetAsOfPeriod,
  budgetGroupName,
  budgetWindowLabel,
  buildBudgetDashboard,
  pickBudgetDashboard,
  type BudgetDashLine,
} from "./dashboard";

function line(partial: Partial<BudgetDashLine> & { glNum: string; period: number; amount: number }): BudgetDashLine {
  return {
    glNum: partial.glNum,
    groupCode: partial.groupCode || "COS",
    glDesc: partial.glDesc || partial.glNum,
    period: partial.period,
    periodLabel: partial.periodLabel || "",
    amount: partial.amount,
    actual: partial.actual == null ? 0 : partial.actual,
  };
}

test("a future fiscal year stays a plan with no actual window", function () {
  assert.equal(budgetAsOfPeriod("2027", new Date(2026, 10, 17)), 0);
  assert.equal(budgetWindowLabel(0), "Full-year plan");
  assert.equal(budgetAsOfPeriod("2026", new Date(2026, 10, 17)), 11);
  assert.equal(budgetWindowLabel(11), "Jan–Nov");
  assert.equal(budgetAsOfPeriod("2025", new Date(2026, 10, 17)), 12);
});

test("pick prefers the active budget for the sidebar year, then the latest active plan", function () {
  const rows = [
    { id: "old", fiscalYear: "2026", status: "active", versionKind: "original", updatedAt: "2026-01-01" },
    { id: "plan", fiscalYear: "2027", status: "active", versionKind: "original", updatedAt: "2026-11-01" },
    { id: "rev", fiscalYear: "2027", status: "active", versionKind: "revised", updatedAt: "2026-11-02" },
    { id: "draft", fiscalYear: "2028", status: "draft", versionKind: "original", updatedAt: "2026-12-01" },
  ];
  assert.equal(pickBudgetDashboard(rows, { year: 2026 })?.id, "old");
  assert.equal(pickBudgetDashboard(rows, { year: 2027 })?.id, "plan");
  assert.equal(pickBudgetDashboard(rows, {})?.id, "plan");
  assert.equal(pickBudgetDashboard(rows, { budgetId: "rev" })?.id, "rev");
  assert.equal(pickBudgetDashboard(rows, { budgetId: "missing" }), null);
});

test("flat monthly goals roll up to the annual plan and keep credits negative", function () {
  const built = buildBudgetDashboard(
    [
      line({ glNum: "51000000", glDesc: "COST OF MERCHANDISE SALES", period: 1, amount: 100 }),
      line({ glNum: "51000000", period: 2, amount: 100 }),
      line({ glNum: "58000000", groupCode: "COS", glDesc: "VENDOR REBATES", period: 1, amount: -40 }),
      line({ glNum: "58000000", period: 2, amount: -40 }),
      line({ glNum: "60210000", groupCode: "LABEXP", glDesc: "Gross Pay", period: 1, amount: 10, periodLabel: "January" }),
      line({ glNum: "60210000", groupCode: "LABEXP", period: 2, amount: 10 }),
    ],
    { asOfPeriod: 0 }
  );
  assert.equal(built.hasActuals, false);
  assert.equal(built.annualBudget, 140);
  assert.equal(built.ytdActual, null);
  assert.equal(built.variance, null);
  assert.equal(built.months[0].label, "Jan");
  assert.equal(built.months[0].budget, 70);
  assert.equal(built.months[0].actual, null);
  assert.equal(built.months[1].label, "Feb");
  assert.equal(built.groups[0].name, "Cost of sales");
  assert.equal(built.groups[0].budget, 120);
  assert.equal(built.groups[1].name, "Labor");
  assert.equal(built.accounts[0].glNum, "51000000");
  assert.equal(built.accounts[0].budget, 200);
  assert.equal(built.accountCount, 3);
});

test("year-to-date variance is actual minus budget through the closed month", function () {
  const built = buildBudgetDashboard(
    [
      line({ glNum: "61200000", groupCode: "OPE", period: 1, amount: 50, actual: 40, periodLabel: "Jan 2026" }),
      line({ glNum: "61200000", groupCode: "OPE", period: 2, amount: 50, actual: 80 }),
      line({ glNum: "61200000", groupCode: "OPE", period: 3, amount: 50, actual: 0 }),
    ],
    { asOfPeriod: 2 }
  );
  assert.equal(built.hasActuals, true);
  assert.equal(built.windowLabel, "Jan–Feb");
  assert.equal(built.ytdBudget, 100);
  assert.equal(built.ytdActual, 120);
  assert.equal(built.variance, 20);
  assert.equal(built.variancePct, 0.2);
  assert.equal(built.annualBudget, 150);
  assert.equal(built.months[2].actual, null);
  assert.equal(built.groups[0].name, "Operating expenses");
  assert.equal(built.groups[0].budget, 100);
  assert.equal(built.groups[0].actual, 120);
});

test("catalog descriptions win over the short group names", function () {
  assert.equal(budgetGroupName("COS", "Cost of merchandise"), "Cost of merchandise");
  assert.equal(budgetGroupName("IS", "IS"), "Other");
  assert.equal(budgetGroupName("GAE", ""), "General admin");
});
