import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  buildCashFlowStatement,
  cashFlowRole,
  isIncomeSummary,
  isPrepaid,
} from "./glCashFlow";
import { classifyGroup, type GlPeriod } from "./glLib";
import { cashFlowToReport } from "./financial-reporting/columns";
import { defaultCfLayout } from "./glStatementLayout";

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

function lineById(stmt: NonNullable<ReturnType<typeof buildCashFlowStatement>>, id: string) {
  const sections = stmt.sections || [];
  for (let s = 0; s < sections.length; s++) {
    const rows = sections[s].lines || [];
    for (let i = 0; i < rows.length; i++) {
      if (rows[i].id === id) return rows[i];
    }
  }
  return null;
}

function lineByLabel(stmt: NonNullable<ReturnType<typeof buildCashFlowStatement>>, re: RegExp) {
  const sections = stmt.sections || [];
  for (let s = 0; s < sections.length; s++) {
    const rows = sections[s].lines || [];
    for (let i = 0; i < rows.length; i++) {
      if (re.test(rows[i].label)) return rows[i];
    }
  }
  return null;
}

test("classifyGroup and cashFlowRole put B PPD EXP on prepaid, not Other", function () {
  assert.equal(classifyGroup("B PPD EXP"), "oca");
  assert.equal(isPrepaid("B PPD EXP"), true);
  assert.equal(cashFlowRole("B PPD EXP", "BS"), "op_asset");
  assert.equal(cashFlowRole("B PPD EXP", "IS"), "op_asset");
});

test("income summary IS is a closing skip — not NI and not Other", function () {
  assert.equal(isIncomeSummary("IS"), true);
  assert.equal(cashFlowRole("IS", "IS"), "equity_skip");
  assert.equal(cashFlowRole("IS", "BS"), "equity_skip");
});

test("prepaid movement is its own operating line and does not create a reconciling dump", function () {
  const periods = [
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: 100 }),
    period({ glNum: "1400", groupCode: "B PPD EXP", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: 40, groupDesc: "Prepaid expenses" }),
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "26", endDate: "2026-12-31", endBal: 80 }),
    period({ glNum: "1400", groupCode: "B PPD EXP", statement: "BS", fiscalYear: "26", endDate: "2026-12-31", endBal: 60, groupDesc: "Prepaid expenses" }),
  ];
  const stmt = buildCashFlowStatement(periods, 2026, 12);
  assert.ok(stmt);
  const ppd = lineById(stmt, "ppd");
  assert.ok(ppd);
  assert.equal(ppd.label, "Prepaid expenses");
  assert.equal(ppd.amount, -20);
  assert.equal(ppd.kind, "working_capital");
  assert.equal(stmt.operating, -20);
  assert.equal(stmt.ties, true);
  assert.equal(Math.abs(stmt.other) < 0.5, true);
  assert.equal(lineByLabel(stmt, /Reconciling items/i), null);
  assert.equal(lineByLabel(stmt, /Other \/ unclassified/i), null);
});

test("IS-tagged prepaid (income-statement misroute) still lands on prepaid, not NI", function () {
  const periods = [
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: 100 }),
    period({ glNum: "1400", groupCode: "B PPD EXP", statement: "IS", fiscalYear: "25", endDate: "2025-12-31", endBal: 40, amount: 4 }),
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "26", endDate: "2026-12-31", endBal: 80 }),
    period({ glNum: "1400", groupCode: "B PPD EXP", statement: "IS", fiscalYear: "26", endDate: "2026-12-31", endBal: 60, amount: 20 }),
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", fiscalYear: "26", endDate: "2026-12-31", amount: 0 }),
  ];
  const stmt = buildCashFlowStatement(periods, 2026, 12);
  assert.ok(stmt);
  assert.equal(stmt.netIncome, 0);
  const ppd = lineById(stmt, "ppd");
  assert.ok(ppd);
  assert.equal(ppd.amount, -20);
  assert.equal(lineById(stmt, "ni") && Math.abs(lineById(stmt, "ni")!.amount) < 0.5, true);
});

test("income summary balance change is skipped instead of dumped into Other", function () {
  const periods = [
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: 100 }),
    period({ glNum: "3900", groupCode: "IS", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: 30 }),
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "26", endDate: "2026-12-31", endBal: 150 }),
    period({ glNum: "3900", groupCode: "IS", statement: "BS", fiscalYear: "26", endDate: "2026-12-31", endBal: 80 }),
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", fiscalYear: "26", endDate: "2026-12-31", amount: 50 }),
  ];
  const stmt = buildCashFlowStatement(periods, 2026, 12);
  assert.ok(stmt);
  assert.equal(stmt.netIncome, 50);
  assert.equal(stmt.operating, 50);
  assert.equal(lineByLabel(stmt, /^IS$/), null);
  assert.ok(stmt.trust && stmt.trust.skippedClosing.some(function (row) { return row.code === "IS"; }));
  assert.equal(stmt.ties, true);
});

test("depreciation add-back is labeled non-cash and reversed out of net PPE", function () {
  const periods = [
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: 100 }),
    period({ glNum: "1600", groupCode: "B PPE", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: 200 }),
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "26", endDate: "2026-12-31", endBal: 120 }),
    period({ glNum: "1600", groupCode: "B PPE", statement: "BS", fiscalYear: "26", endDate: "2026-12-31", endBal: 230 }),
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", fiscalYear: "26", endDate: "2026-12-31", amount: 70 }),
    period({ glNum: "7000", groupCode: "DEPR", statement: "IS", fiscalYear: "26", endDate: "2026-12-31", amount: 20 }),
  ];
  const stmt = buildCashFlowStatement(periods, 2026, 12);
  assert.ok(stmt);
  assert.equal(stmt.netIncome, 50);
  assert.equal(stmt.depreciation, 20);
  const dep = lineById(stmt, "dep");
  assert.ok(dep);
  assert.equal(dep.kind, "noncash");
  assert.match(dep.label, /Depreciation/);
  assert.match(dep.hint, /Non-cash/i);
  const ppe = lineById(stmt, "ppe");
  assert.ok(ppe);
  assert.equal(ppe.amount, -50);
  assert.equal(stmt.operating, 70);
  assert.equal(stmt.investing, -50);
  assert.equal(stmt.ties, true);
  assert.ok(stmt.nonCash && stmt.nonCash.length === 1);
});

test("accrued expenses stay a named working-capital line", function () {
  const periods = [
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: 100 }),
    period({ glNum: "2100", groupCode: "B ACCREXP", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: 10 }),
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "26", endDate: "2026-12-31", endBal: 130 }),
    period({ glNum: "2100", groupCode: "B ACCREXP", statement: "BS", fiscalYear: "26", endDate: "2026-12-31", endBal: 40 }),
  ];
  const stmt = buildCashFlowStatement(periods, 2026, 12);
  assert.ok(stmt);
  const acc = lineById(stmt, "accrexp");
  assert.ok(acc);
  assert.equal(acc.amount, 30);
  assert.match(acc.hint, /Non-cash until paid/i);
  assert.equal(stmt.ties, true);
});

test("unmapped leftover is named, not Reconciling items, and Coder 1 map can rehome it", function () {
  const periods = [
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: 100 }),
    period({ glNum: "1800", groupCode: "B FOOAST", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: 0 }),
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "26", endDate: "2026-12-31", endBal: 70 }),
    period({ glNum: "1800", groupCode: "B FOOAST", statement: "BS", fiscalYear: "26", endDate: "2026-12-31", endBal: 30 }),
  ];
  const dumped = buildCashFlowStatement(periods, 2026, 12);
  assert.ok(dumped);
  const named = lineByLabel(dumped, /B FOOAST/);
  assert.ok(named);
  assert.notEqual(named.kind, "residual");
  assert.equal(named.kind, "investing");
  assert.equal(lineByLabel(dumped, /Reconciling items/i), null);
  assert.equal(dumped.sections.some(function (s) { return s.id === "other"; }), false);
  assert.ok(dumped.trust && dumped.trust.unmappedGroups.some(function (g) { return g.code === "B FOOAST"; }));
  assert.ok(dumped.trust && dumped.trust.unmappedAccounts.some(function (row) {
    return row.glNum === "1800" && row.groupCode === "B FOOAST" && row.heuristicSection === "investing";
  }));
  assert.match(dumped.trust!.residualNote, /Unmapped GL accounts with activity/);
  assert.equal(Math.abs(dumped.other) < 0.5, true);
  assert.equal(dumped.investing, -30);

  const mapped = buildCashFlowStatement(periods, 2026, 12, { groupMap: { "B FOOAST": "investing" } });
  assert.ok(mapped);
  assert.equal(lineByLabel(mapped, /B FOOAST/), null);
  assert.ok(lineById(mapped, "invest_other") || lineById(mapped, "othast"));
  assert.equal(mapped.investing, -30);
  assert.equal(Math.abs(mapped.other) < 0.5, true);
  assert.equal(mapped.trust && mapped.trust.unmappedAccounts.length, 0);
});

test("Coder 2 cashFlowToReport still consumes O/I/F sections and columns", function () {
  const periods = [
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: 80 }),
    period({ glNum: "2000", groupCode: "B AP", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: 80 }),
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "26", endDate: "2026-12-31", endBal: 150 }),
    period({ glNum: "2000", groupCode: "B AP", statement: "BS", fiscalYear: "26", endDate: "2026-12-31", endBal: 150 }),
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", fiscalYear: "26", endDate: "2026-12-31", amount: 100 }),
    period({ glNum: "5000", groupCode: "COS", statement: "IS", fiscalYear: "26", endDate: "2026-12-31", amount: 40 }),
  ];
  const stmt = buildCashFlowStatement(periods, 2026, 12);
  assert.ok(stmt);
  const report = cashFlowToReport(stmt, {
    key: "fy2026-p12",
    fiscalYear: 2026,
    fiscalPeriod: 12,
    calendarYear: 2026,
    calendarMonth: 12,
    calendarKey: "2026-12",
    endDate: "2026-12-31",
    label: "Dec 2026",
    fiscalLabel: "FY 2026 P12",
  });
  assert.equal(report.kind, "cf");
  assert.equal(report.columns[0].id, "amount");
  assert.ok(report.lines.some(function (row) { return row.id === "operating-h"; }));
  assert.equal(typeof report.ties, "boolean");
});

test("default CF layout keeps Coder 5 ids and names prepaid / residual", function () {
  const layout = defaultCfLayout();
  const ids = layout.lines.map(function (row) { return row.id; });
  assert.ok(ids.indexOf("ni") >= 0);
  assert.ok(ids.indexOf("dep") >= 0);
  assert.ok(ids.indexOf("ppd") >= 0);
  assert.ok(ids.indexOf("plug") >= 0);
  assert.ok(ids.indexOf("ar") >= 0);
  const other = layout.sections.find(function (row) { return row.id === "other"; });
  assert.equal(other && other.label, "Unexplained residual");
  const plug = layout.lines.find(function (row) { return row.id === "plug"; });
  assert.equal(plug && plug.label, "Unexplained residual");
});

test("cash-flow UI and help drop the opaque bucket labels", function () {
  const page = readFileSync(join(process.cwd(), "app/gl-dash/cash-flow/page.tsx"), "utf8");
  const help = readFileSync(join(process.cwd(), "app/lib/help/bi/glDash.ts"), "utf8");
  const builder = readFileSync(join(process.cwd(), "app/lib/glCashFlow.ts"), "utf8");
  assert.match(page, /cf-trust-strip/);
  assert.match(page, /Non-cash/);
  assert.match(page, /Unexplained residual/);
  assert.match(page, /CashFlowUnmappedAccounts/);
  assert.match(page, /cf-unmapped-chip/);
  assert.doesNotMatch(page, /Reconciling items/);
  assert.doesNotMatch(page, /Other \/ unclassified/);
  assert.match(help, /B PPD EXP/);
  assert.match(help, /not on the O\/I\/F map/);
  assert.match(builder, /groupMap/);
  assert.match(builder, /CODER1|glCashFlowMap/);
  assert.match(builder, /unmappedAccounts/);
});

test("heuristic-classified GL accounts with activity are still listed as unmapped", function () {
  const periods = [
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: 200 }),
    period({ glNum: "1700", groupCode: "B VEHICLE", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: 0, glDesc: "Delivery van", groupDesc: "Vehicles" }),
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "26", endDate: "2026-12-31", endBal: 150 }),
    period({ glNum: "1700", groupCode: "B VEHICLE", statement: "BS", fiscalYear: "26", endDate: "2026-12-31", endBal: 50, glDesc: "Delivery van", groupDesc: "Vehicles" }),
  ];
  assert.equal(cashFlowRole("B VEHICLE", "BS"), "invest");
  const stmt = buildCashFlowStatement(periods, 2026, 12);
  assert.ok(stmt);
  assert.equal(stmt.investing, -50);
  assert.ok(stmt.trust);
  const row = stmt.trust.unmappedAccounts.find(function (item) { return item.glNum === "1700"; });
  assert.ok(row);
  assert.equal(row.groupCode, "B VEHICLE");
  assert.equal(row.heuristicRole, "invest");
  assert.equal(row.heuristicSection, "investing");
  assert.match(row.note, /not on the O\/I\/F map/);
  assert.match(stmt.trust.residualNote, /1700/);
});

test("mapped Inform accounts with activity are not listed as unmapped", function () {
  const periods = [
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: 100 }),
    period({ glNum: "1400", groupCode: "B PPD EXP", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: 40 }),
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "26", endDate: "2026-12-31", endBal: 80 }),
    period({ glNum: "1400", groupCode: "B PPD EXP", statement: "BS", fiscalYear: "26", endDate: "2026-12-31", endBal: 60 }),
  ];
  const stmt = buildCashFlowStatement(periods, 2026, 12);
  assert.ok(stmt);
  assert.equal(stmt.trust && stmt.trust.unmappedAccounts.length, 0);
  assert.match(stmt.trust!.residualNote, /Every active GL account is on the O\/I\/F map/);
});

test("account-level groupMap override rehomes one GL number and clears it from unmapped", function () {
  const periods = [
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: 100 }),
    period({ glNum: "1800", groupCode: "B FOOAST", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: 0 }),
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "26", endDate: "2026-12-31", endBal: 70 }),
    period({ glNum: "1800", groupCode: "B FOOAST", statement: "BS", fiscalYear: "26", endDate: "2026-12-31", endBal: 30 }),
  ];
  const stmt = buildCashFlowStatement(periods, 2026, 12, { groupMap: { "1800": "investing" } });
  assert.ok(stmt);
  assert.equal(stmt.investing, -30);
  assert.equal(stmt.trust && stmt.trust.unmappedAccounts.length, 0);
  assert.equal(cashFlowRole("B FOOAST", "BS", { "1800": "investing" }, "1800"), "invest");
});

test("zero-activity unmapped accounts are not listed", function () {
  const periods = [
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: 100 }),
    period({ glNum: "1800", groupCode: "B FOOAST", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: 10 }),
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "26", endDate: "2026-12-31", endBal: 100 }),
    period({ glNum: "1800", groupCode: "B FOOAST", statement: "BS", fiscalYear: "26", endDate: "2026-12-31", endBal: 10 }),
  ];
  const stmt = buildCashFlowStatement(periods, 2026, 12);
  assert.ok(stmt);
  assert.equal(stmt.trust && stmt.trust.unmappedAccounts.length, 0);
});
