import test from "node:test";
import assert from "node:assert/strict";
import type { GlPeriod } from "./glLib";
import {
  buildStatement,
  defaultLineIdForGroup,
  mappingCatalog,
  parseStatementKind,
  resolveLineId,
  resolveStatementAsOf,
  statementExportRows,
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

test("Inform groups map onto formatted P&L and balance-sheet lines", function () {
  assert.equal(parseStatementKind("Balance Sheet"), "bs");
  assert.equal(defaultLineIdForGroup("pl", "PSI"), "sales-product");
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
  const gp = built.lines.find(function (row) {
    return row.id === "gross-profit";
  });
  assert.equal(gp && gp.money.ytd, 110);
  assert.ok(built.accounts.length >= 2);
  assert.ok(statementExportRows(built).length > 4);
});

test("balance sheet recon badge is RECONCILED when the as-of trial balance ties", function () {
  const periods = [
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", period: 12, endBal: 80, amount: 5 }),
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
  assert.equal(cash && cash.money.ytd, 80);
  assert.equal(ap && ap.money.ytd, 80);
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
