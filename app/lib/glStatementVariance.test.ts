import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import type { GlPeriod } from "./glLib";
import {
  STATEMENT_MONEY_COLUMNS,
  buildStatement,
  lineActivity,
  statementColumnDrills,
} from "./glStatement";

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

test("variance and budget money columns drill; percents do not", function () {
  const money = STATEMENT_MONEY_COLUMNS.filter(statementColumnDrills).map(function (col) {
    return col.key;
  });
  assert.deepEqual(money, ["current", "ytd", "priorYear", "budget", "variance", "vsBudget"]);
  assert.equal(statementColumnDrills(STATEMENT_MONEY_COLUMNS.find(function (col) { return col.key === "variancePct"; })!), false);
  assert.equal(statementColumnDrills(STATEMENT_MONEY_COLUMNS.find(function (col) { return col.key === "vsBudgetPct"; })!), false);
});

test("line activity sums accounts on the statement line by month", function () {
  const periods = [
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 11, amount: 40, endBal: 40, endDate: "2025-11-30" }),
    period({ glNum: "4100", groupCode: "PSI", statement: "IS", period: 11, amount: 10, endBal: 10, endDate: "2025-11-30" }),
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 12, amount: 80, endBal: 120, endDate: "2025-12-31" }),
    period({ glNum: "4100", groupCode: "PSI", statement: "IS", period: 12, amount: 20, endBal: 30, endDate: "2025-12-31" }),
    period({ glNum: "5000", groupCode: "COS", statement: "IS", period: 12, amount: 15, endBal: 15, endDate: "2025-12-31" }),
  ];
  const months = lineActivity(periods, ["4000", "4100"]);
  assert.equal(months.length, 2);
  assert.equal(months[0].period, 11);
  assert.equal(months[0].amount, 50);
  assert.equal(months[0].endBal, 50);
  assert.equal(months[1].period, 12);
  assert.equal(months[1].amount, 100);
  assert.equal(months[1].endBal, 150);
});

test("P&L variance line has accounts the drill page can list", function () {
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
    budgetLines: [{ glNum: "4000", groupCode: "PSI", period: 12, amount: 150 }],
  });
  const sales = built.lines.find(function (row) {
    return row.id === "sales-product";
  });
  assert.ok(sales);
  assert.equal(sales && sales.money.variance, 20);
  assert.equal(sales && sales.money.vsBudget, 30);
  const accts = built.accounts.filter(function (row) {
    return row.lineId === "sales-product";
  });
  assert.equal(accts.length, 1);
  assert.equal(accts[0].glNum, "4000");
  assert.equal(accts[0].money.variance, 20);
});

test("statement view sends variance money cells to the line drill page", function () {
  const view = readFileSync(new URL("../components/GlStatementView.tsx", import.meta.url), "utf8");
  const page = readFileSync(new URL("../gl-dash/statements/variance/page.tsx", import.meta.url), "utf8");
  const route = readFileSync(new URL("../api/gl/statements/variance/route.ts", import.meta.url), "utf8");
  const load = readFileSync(new URL("./glStatementLoad.ts", import.meta.url), "utf8");
  assert.equal(view.indexOf("statementColumnDrills") >= 0, true);
  assert.equal(view.indexOf("/gl-dash/statements/variance") >= 0, true);
  assert.equal(view.indexOf("stmtLine") >= 0, true);
  assert.equal(view.indexOf('col.key === "current" || col.key === "ytd" || col.key === "priorYear"') >= 0, false);
  assert.equal(page.indexOf("gl-variance-accounts") >= 0, true);
  assert.equal(page.indexOf("gl-variance-monthly") >= 0, true);
  assert.equal(page.indexOf("/gl-dash/cash-flow") >= 0, false);
  assert.equal(route.indexOf("loadStatementLineDrill") >= 0, true);
  assert.equal(load.indexOf("lineActivity") >= 0, true);
});
