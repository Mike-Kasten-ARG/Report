import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { join } from "path";
import { buildCashFlowStatement } from "./glCashFlow";
import {
  CF_LINE_ACCOUNTS_EMPTY,
  CF_LINE_MONTHS_EMPTY,
  attachCashFlowLineDrills,
  buildCashFlowLineDrill,
  cashFlowActivityHref,
  findCashFlowLine,
  monthsForLineAccounts,
} from "./glCashFlowDrill";
import type { GlPeriod } from "./glLib";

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

function prepaidPeriods(): GlPeriod[] {
  return [
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "25", period: 12, endDate: "2025-12-31", endBal: 100 }),
    period({ glNum: "1400", groupCode: "B PPD EXP", statement: "BS", fiscalYear: "25", period: 12, endDate: "2025-12-31", endBal: 40, glDesc: "Prepaid insurance" }),
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "26", period: 6, endDate: "2026-06-30", endBal: 90 }),
    period({ glNum: "1400", groupCode: "B PPD EXP", statement: "BS", fiscalYear: "26", period: 6, endDate: "2026-06-30", endBal: 50, glDesc: "Prepaid insurance" }),
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "26", period: 12, endDate: "2026-12-31", endBal: 80 }),
    period({ glNum: "1400", groupCode: "B PPD EXP", statement: "BS", fiscalYear: "26", period: 12, endDate: "2026-12-31", endBal: 60, glDesc: "Prepaid insurance" }),
  ];
}

test("prepaid CF line lists the contributing GL account", function () {
  const periods = prepaidPeriods();
  const stmt = buildCashFlowStatement(periods, 2026, 12);
  assert.ok(stmt);
  const ppd = findCashFlowLine(stmt, "ppd");
  assert.ok(ppd);
  assert.equal(ppd.amount, -20);
  assert.ok(ppd.accounts && ppd.accounts.length === 1);
  assert.equal(ppd.accounts[0].glNum, "1400");
  assert.equal(ppd.accounts[0].amount, -20);
  assert.equal(ppd.accounts[0].begin, 40);
  assert.equal(ppd.accounts[0].end, 60);
});

test("net income line lists income accounts, not cash", function () {
  const periods = [
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: 100 }),
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "26", endDate: "2026-12-31", endBal: 160 }),
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", fiscalYear: "26", endDate: "2026-12-31", amount: 100, glDesc: "Sales" }),
    period({ glNum: "5000", groupCode: "COS", statement: "IS", fiscalYear: "26", endDate: "2026-12-31", amount: 40, glDesc: "Cost of sales" }),
  ];
  const stmt = buildCashFlowStatement(periods, 2026, 12);
  assert.ok(stmt);
  const ni = findCashFlowLine(stmt, "ni");
  assert.ok(ni);
  assert.equal(ni.amount, 60);
  const nums = (ni.accounts || []).map(function (row) {
    return row.glNum;
  });
  assert.ok(nums.indexOf("4000") >= 0);
  assert.ok(nums.indexOf("5000") >= 0);
  assert.equal(nums.indexOf("1000"), -1);
});

test("attachCashFlowLineDrills adds monthly cash activity for those accounts", function () {
  const periods = prepaidPeriods();
  const stmt = attachCashFlowLineDrills(buildCashFlowStatement(periods, 2026, 12)!, periods);
  const drill = buildCashFlowLineDrill(stmt, periods, "ppd");
  assert.ok(drill);
  assert.equal(drill.accountsEmpty, false);
  assert.equal(drill.monthsEmpty, false);
  assert.ok(drill.months.length >= 1);
  let total = 0;
  for (let i = 0; i < drill.months.length; i++) total += drill.months[i].amount;
  assert.equal(Math.round(total * 100) / 100, -20);
  assert.ok(
    drill.months.every(function (row) {
      return Math.abs(row.amount) >= 0.5;
    })
  );
});

test("unexplained residual / missing line is a clear empty state, not silent zeros", function () {
  const periods = [
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: 100 }),
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "26", endDate: "2026-12-31", endBal: 100 }),
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", fiscalYear: "26", endDate: "2026-12-31", amount: 0 }),
  ];
  const stmt = attachCashFlowLineDrills(buildCashFlowStatement(periods, 2026, 12)!, periods);
  const plug = findCashFlowLine(stmt, "plug");
  assert.equal(plug, null);
  const missing = buildCashFlowLineDrill(stmt, periods, "plug");
  assert.equal(missing, null);
  const ni = findCashFlowLine(stmt, "ni");
  assert.ok(ni);
  assert.deepEqual(ni.accounts || [], []);
  const drill = buildCashFlowLineDrill(stmt, periods, "ni");
  assert.ok(drill);
  assert.equal(drill.accountsEmpty, true);
  assert.equal(drill.monthsEmpty, true);
  assert.equal(drill.accountsEmptyMessage, CF_LINE_ACCOUNTS_EMPTY);
  assert.equal(drill.monthsEmptyMessage, CF_LINE_MONTHS_EMPTY);
  assert.match(CF_LINE_ACCOUNTS_EMPTY, /No GL accounts contributed/);
  assert.doesNotMatch(CF_LINE_ACCOUNTS_EMPTY, /\$0/);
});

test("monthsForLineAccounts drops zero months", function () {
  const periods = [
    period({ glNum: "1200", groupCode: "B AR", statement: "BS", fiscalYear: "25", period: 12, endDate: "2025-12-31", endBal: 10 }),
    period({ glNum: "1200", groupCode: "B AR", statement: "BS", fiscalYear: "26", period: 1, endDate: "2026-01-31", endBal: 10 }),
    period({ glNum: "1200", groupCode: "B AR", statement: "BS", fiscalYear: "26", period: 2, endDate: "2026-02-28", endBal: 30 }),
  ];
  const months = monthsForLineAccounts(
    periods,
    [{ glNum: "1200", glDesc: "AR", groupCode: "B AR", groupDesc: "AR", amount: -20, begin: 10, end: 30 }],
    "2026-02",
    2026
  );
  assert.equal(months.length, 1);
  assert.equal(months[0].key, "2026-02");
  assert.equal(months[0].amount, -20);
});

test("cashFlowActivityHref stays on the CF activity page and keeps query scope", function () {
  const href = cashFlowActivityHref("1400", "?year=2026&month=12&tenant=acme");
  assert.match(href, /\/gl-dash\/cash-flow\/activity\?/);
  assert.match(href, /item=1400/);
  assert.match(href, /kind=cf/);
  assert.match(href, /year=2026/);
  assert.match(href, /month=12/);
  assert.doesNotMatch(href, /statements\/activity/);
  const scoped = cashFlowActivityHref("1400", "?year=2026&month=12&tenant=all", "cpg");
  assert.match(scoped, /tenant=cpg/);
  assert.doesNotMatch(scoped, /tenant=all/);
});

test("CF line drill UI reuses fmtAcct / empty states and stays off recon + Coder 4 files", function () {
  const page = readFileSync(join(process.cwd(), "app/gl-dash/cash-flow/page.tsx"), "utf8");
  const drill = readFileSync(join(process.cwd(), "app/components/CashFlowLineDrill.tsx"), "utf8");
  const activity = readFileSync(join(process.cwd(), "app/gl-dash/cash-flow/activity/page.tsx"), "utf8");
  const route = readFileSync(join(process.cwd(), "app/api/gl/cash-flow/route.ts"), "utf8");
  const lib = readFileSync(join(process.cwd(), "app/lib/glCashFlowDrill.ts"), "utf8");
  assert.match(page, /CashFlowSectionCard/);
  assert.match(page, /query\.suffix/);
  assert.match(drill, /fmtAcct/);
  assert.match(drill, /UiEmpty/);
  assert.match(drill, /cf-line-toggle-/);
  assert.match(drill, /cf-line-drill-/);
  assert.match(drill, /Accounts contributing/);
  assert.match(drill, /Monthly activity/);
  assert.match(drill, /cashFlowActivityHref/);
  assert.doesNotMatch(drill, /StatementReconBadge/);
  assert.doesNotMatch(drill, /glBooksVariance/);
  assert.doesNotMatch(drill, /glStatementScope/);
  assert.doesNotMatch(lib, /RECONCILED/);
  assert.match(activity, /fmtAcct/);
  assert.match(activity, /query\.suffix/);
  assert.match(activity, /UiEmpty/);
  assert.match(activity, /Back to Cash Flow/);
  assert.match(route, /attachCashFlowLineDrills/);
  assert.match(route, /requireGlRead/);
  const plActivity = readFileSync(join(process.cwd(), "app/gl-dash/statements/activity/page.tsx"), "utf8");
  assert.doesNotMatch(plActivity, /cash-flow\/activity/);
});
