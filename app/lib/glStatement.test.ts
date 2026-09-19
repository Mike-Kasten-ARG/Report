import test from "node:test";
import assert from "node:assert/strict";
import type { GlPeriod } from "./glLib";
import {
  annotateMappingRows,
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
  assert.doesNotMatch(built.recon.note, /\$|difference/i);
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

test("Income Summary gap group is flagged reconciling and parked so the P&L is RECONCILED", function () {
  const periods = [
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 12, amount: 100, endBal: 100 }),
    period({ glNum: "5000", groupCode: "COS", statement: "IS", period: 12, amount: 40, endBal: 40 }),
    period({ glNum: "5099", groupCode: "OTHCOGS", statement: "IS", period: 12, amount: 6.229, endBal: 6.229 }),
    period({ glNum: "3900", groupCode: "IS", statement: "BS", period: 12, amount: 60, endBal: 60 }),
  ];
  const open = buildStatement({ kind: "pl", periods: periods, year: 2026, month: 12 });
  assert.equal(open.recon.status, "reconciled");
  assert.equal(open.recon.label, "RECONCILED");
  assert.equal(open.recon.netIncome, 60);
  assert.ok(open.reconcilingGroups.indexOf("OTHCOGS") >= 0);
  const flagged = annotateMappingRows(mappingCatalog(periods, "pl", { groups: {}, accounts: {} }), open);
  const oth = flagged.find(function (row) {
    return row.groupCode === "OTHCOGS";
  });
  assert.equal(oth && oth.issue, "reconciling");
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

test("current month defaults to the last period with P&L activity, not an empty P12", function () {
  const periods = [
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 8, amount: 90, endBal: 900 }),
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 12, amount: 0, endBal: 900 }),
    period({ glNum: "5000", groupCode: "COS", statement: "IS", period: 8, amount: 30, endBal: 300 }),
    period({ glNum: "5000", groupCode: "COS", statement: "IS", period: 12, amount: 0, endBal: 300 }),
    period({ glNum: "3900", groupCode: "IS", statement: "BS", period: 8, amount: 600, endBal: 600 }),
    period({ glNum: "3900", groupCode: "IS", statement: "BS", period: 12, amount: 600, endBal: 600 }),
  ];
  const auto = resolveStatementAsOf(periods, 2026, null);
  assert.equal(auto.period, 8);
  assert.equal(auto.explicit, false);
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
