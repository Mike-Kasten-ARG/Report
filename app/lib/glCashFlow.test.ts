import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  buildCashFlowStatement,
  cashFlowCashRecon,
  cashFlowRole,
  isIncomeSummary,
  isPrepaid,
  looksLikeInformCashAccount,
  looksLikeInformDepreciation,
  looksLikeInformDividendOrDraw,
} from "./glCashFlow";
import {
  classifyGroup,
  periodsFromGlBalanceRows,
  periodsForCombinedView,
  pickPreferredReport,
  presentAmount,
  type GlBalanceSourceRow,
  type GlPeriod,
} from "./glLib";
import { mergeCashFlowStatements } from "./glCashFlowCombined";
import { buildStatement } from "./glStatement";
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
  assert.equal(cashFlowRole("REV", "IS"), "income");
  assert.equal(cashFlowRole("LABEXP", "IS"), "income");
  assert.equal(cashFlowRole("OPE", "IS"), "income");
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
  assert.equal(stmt.periodActivity, -20);
  assert.equal(stmt.impliedEndCash, 80);
  assert.equal(stmt.ties, true);
  assert.equal(stmt.recon.status, "reconciled");
  assert.match(stmt.recon.label, /RECONCILED/i);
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
  assert.equal(dumped.periodActivity, -30);
  assert.equal(dumped.impliedEndCash, 70);
  assert.equal(dumped.recon.status, "reconciled");
  assert.equal(dumped.ties, true);

  const mapped = buildCashFlowStatement(periods, 2026, 12, { groupMap: { "B FOOAST": "investing" } });
  assert.ok(mapped);
  assert.equal(lineByLabel(mapped, /B FOOAST/), null);
  assert.ok(lineById(mapped, "invest_other") || lineById(mapped, "othast"));
  assert.equal(mapped.investing, -30);
  assert.equal(Math.abs(mapped.other) < 0.5, true);
  assert.equal(mapped.trust && mapped.trust.unmappedAccounts.length, 0);
  assert.equal(mapped.periodActivity, -30);
  assert.equal(mapped.impliedEndCash, 70);
  assert.equal(mapped.recon.status, "reconciled");
  assert.equal(mapped.ties, true);
});

test("Coder 2 cashFlowToReport still consumes O/I/F sections and columns", function () {
  const periods = [
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: 80 }),
    period({ glNum: "2000", groupCode: "B AP", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: 80 }),
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "26", endDate: "2026-12-31", endBal: 210 }),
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
  assert.ok(report.lines.some(function (row) { return row.id === "begin-cash"; }));
  assert.ok(report.lines.some(function (row) { return row.id === "end-cash"; }));
  assert.equal(typeof report.ties, "boolean");
  assert.ok(report.recon);
  assert.equal(report.recon.status, "reconciled");
  assert.equal(report.periodActivity, stmt.periodActivity);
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

test("cashFlowCashRecon uses the 0.1% Inform tolerance", function () {
  const ok = cashFlowCashRecon(100000, 500, 300, 200, 101000);
  assert.equal(ok.periodActivity, 1000);
  assert.equal(ok.impliedEndCash, 101000);
  assert.equal(ok.ties, true);
  assert.equal(ok.recon.status, "reconciled");
  assert.equal(ok.recon.label, "RECONCILED");

  const atTolerance = cashFlowCashRecon(100000, 0, 0, 0, 99900);
  assert.equal(atTolerance.recon.status, "reconciled");

  const over = cashFlowCashRecon(100000, 0, 0, 0, 99899);
  assert.equal(over.recon.status, "review_required");
  assert.equal(over.recon.label, "REVIEW REQUIRED");
  assert.equal(over.ties, false);

  const bothZero = cashFlowCashRecon(0, 0, 0, 0, 0);
  assert.equal(bothZero.recon.status, "reconciled");
});

test("cash-flow UI and help drop the opaque bucket labels", function () {
  const page = readFileSync(join(process.cwd(), "app/gl-dash/cash-flow/page.tsx"), "utf8");
  const help = readFileSync(join(process.cwd(), "app/lib/help/bi/glDash.ts"), "utf8");
  const builder = readFileSync(join(process.cwd(), "app/lib/glCashFlow.ts"), "utf8");
  const view = readFileSync(join(process.cwd(), "app/components/GlStatementView.tsx"), "utf8");
  const badge = readFileSync(join(process.cwd(), "app/components/StatementReconBadge.tsx"), "utf8");
  assert.match(page, /cf-trust-strip/);
  assert.match(page, /cf-cash-recon/);
  assert.match(page, /StatementReconBadge/);
  assert.match(page, /Beginning cash \+ period activity/);
  assert.match(page, /Non-cash/);
  assert.match(page, /Unexplained residual/);
  assert.match(page, /CashFlowUnmappedAccounts/);
  assert.match(page, /cf-unmapped-chip/);
  assert.doesNotMatch(page, /Reconciling items/);
  assert.doesNotMatch(page, /Other \/ unclassified/);
  assert.match(help, /B PPD EXP/);
  assert.match(help, /not on the O\/I\/F map/);
  assert.match(help, /RECONCILED/);
  assert.match(builder, /groupMap/);
  assert.match(builder, /CODER1|glCashFlowMap/);
  assert.match(builder, /unmappedAccounts/);
  assert.match(builder, /cashFlowCashRecon/);
  assert.match(view, /StatementReconBadge/);
  assert.match(badge, /gl-statement-recon-badge/);
  assert.match(badge, /RECONCILED|recon\.label/);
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
  assert.equal(stmt.recon.status, "reconciled");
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

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

function ytdBals(p9: number): number[] {
  const bals: number[] = [];
  for (let i = 1; i <= 12; i++) bals.push(i <= 9 ? (p9 * i) / 9 : p9);
  return bals;
}

function src(
  partial: Partial<GlBalanceSourceRow> & { glNum: string; groupCode: string; bals: number[] }
): GlBalanceSourceRow {
  return {
    tenantId: partial.tenantId || "cpg",
    glNum: partial.glNum,
    glDesc: partial.glDesc || partial.glNum,
    groupCode: partial.groupCode,
    groupDesc: partial.groupDesc || partial.groupCode,
    reports: partial.reports != null ? partial.reports : "INCOME STATEMENT",
    fiscalYear: partial.fiscalYear || "26",
    fiscal01: partial.fiscal01 == null ? "" : partial.fiscal01,
    suf: partial.suf == null ? "00" : partial.suf,
    bals: partial.bals,
  };
}

function cashFlowAndPlNi(rows: GlBalanceSourceRow[], mode: "single" | "combined" = "single") {
  let periods = periodsFromGlBalanceRows(rows, 2026, 2).periods;
  periods = periodsForCombinedView(periods, mode);
  const pl = buildStatement({ kind: "pl", periods: periods, year: 2026, month: 9 });
  const cf = buildCashFlowStatement(periods, 2026, 9);
  assert.ok(cf);
  return { pl: round2(pl.recon.netIncome), cf: round2(cf!.netIncome), stmt: cf! };
}

function codesOn(stmt: NonNullable<ReturnType<typeof buildCashFlowStatement>>, id: string): string[] {
  const line = lineById(stmt, id);
  const out: string[] = [];
  const groups = line && line.groups ? line.groups : [];
  for (let i = 0; i < groups.length; i++) out.push(groups[i].code);
  const accounts = line && line.accounts ? line.accounts : [];
  for (let i = 0; i < accounts.length; i++) out.push(accounts[i].groupCode);
  return out;
}

/** Real loadGlPeriods rows: P&L + IS catch-all + TB copies + BS CURASTS/CURLIA. */
function scopedTenantRows(
  tenantId: string,
  reports: string,
  pl: { rev: number; cos: number; labexp: number },
  bs: { cash: number; ar: number; ap: number }
): GlBalanceSourceRow[] {
  return [
    src({ tenantId: tenantId, glNum: "41000000", groupCode: "REV", reports: reports, bals: ytdBals(-pl.rev) }),
    src({ tenantId: tenantId, glNum: "51000000", groupCode: "COS", reports: reports, bals: ytdBals(pl.cos) }),
    src({ tenantId: tenantId, glNum: "61000000", groupCode: "LABEXP", reports: reports, bals: ytdBals(pl.labexp) }),
    src({ tenantId: tenantId, glNum: "62000000", groupCode: "OPE", reports: reports, bals: ytdBals(0) }),
    src({
      tenantId: tenantId,
      glNum: "41000000",
      groupCode: "IS",
      reports: "Income Statement",
      bals: ytdBals(-pl.rev),
    }),
    src({
      tenantId: tenantId,
      glNum: "41000000",
      groupCode: "REV",
      reports: "Trial Balance",
      bals: ytdBals(-pl.rev * 40),
    }),
    src({
      tenantId: tenantId,
      glNum: "10000000",
      groupCode: "CURASTS",
      reports: "Balance Sheet",
      bals: ytdBals(bs.cash),
    }),
    src({
      tenantId: tenantId,
      glNum: "11000000",
      groupCode: "CURASTS",
      reports: "Balance Sheet",
      bals: ytdBals(bs.ar),
    }),
    src({
      tenantId: tenantId,
      glNum: "20000000",
      groupCode: "CURLIA",
      reports: "Balance Sheet",
      bals: ytdBals(bs.ap),
    }),
    src({
      tenantId: tenantId,
      glNum: "10000000",
      groupCode: "CURASTS",
      reports: "Trial Balance",
      bals: ytdBals(bs.cash * 40),
    }),
  ];
}

test("cross-tenant group reports must not pick Balance Sheet for REV", function () {
  assert.equal(pickPreferredReport(["P&L Statement"]), "P&L Statement");
  assert.equal(pickPreferredReport(["Balance Sheet"]), "Balance Sheet");
  assert.equal(
    pickPreferredReport(["P&L Statement", "Balance Sheet"]),
    "Balance Sheet",
    "combined DISTINCT ON group_code alone files REV as BS because the shorter/alpha label wins"
  );
});

test("combined CPG+BF cash-flow NI equals P&L NI when each tenant keeps its own reports", function () {
  const cpg = [
    src({ tenantId: "cpg", glNum: "41000000", groupCode: "REV", reports: "P&L Statement", bals: ytdBals(-900) }),
    src({ tenantId: "cpg", glNum: "51000000", groupCode: "COS", reports: "P&L Statement", bals: ytdBals(300) }),
  ];
  const bf = [
    src({ tenantId: "bf", glNum: "41000000", groupCode: "REV", reports: "Income Statement", bals: ytdBals(-1800) }),
    src({ tenantId: "bf", glNum: "51000000", groupCode: "COS", reports: "Income Statement", bals: ytdBals(600) }),
  ];
  const cpgNi = cashFlowAndPlNi(cpg);
  const bfNi = cashFlowAndPlNi(bf);
  const combined = cashFlowAndPlNi(cpg.concat(bf), "combined");
  assert.equal(cpgNi.pl, 600);
  assert.equal(cpgNi.cf, cpgNi.pl);
  assert.equal(bfNi.pl, 1200);
  assert.equal(bfNi.cf, bfNi.pl);
  assert.equal(combined.pl, 1800);
  assert.equal(combined.cf, combined.pl);
  assert.equal(combined.cf, round2(cpgNi.cf + bfNi.cf));
});

test("scoped TB/BS rows do not steal P&L NI on single-tenant or combined cash flow", function () {
  assert.equal(cashFlowRole("REV", "IS"), "income");
  assert.equal(cashFlowRole("LABEXP", "IS"), "income");
  assert.equal(cashFlowRole("OPE", "IS"), "income");
  assert.equal(cashFlowRole("REV", "BS"), "income");
  const cpg = scopedTenantRows(
    "cpg",
    "P&L Statement",
    { rev: 900, cos: 300, labexp: 0 },
    { cash: 500000, ar: 250000, ap: 180000 }
  );
  const bf = scopedTenantRows(
    "bf",
    "Income Statement",
    { rev: 1800, cos: 600, labexp: 0 },
    { cash: 800000, ar: 400000, ap: 220000 }
  );
  const cpgNi = cashFlowAndPlNi(cpg, "single");
  const bfNi = cashFlowAndPlNi(bf, "single");
  const combined = cashFlowAndPlNi(cpg.concat(bf), "combined");
  assert.equal(cpgNi.pl, 600);
  assert.equal(cpgNi.cf, cpgNi.pl);
  assert.equal(bfNi.pl, 1200);
  assert.equal(bfNi.cf, bfNi.pl);
  assert.equal(combined.pl, 1800);
  assert.equal(combined.cf, combined.pl);
  assert.equal(combined.cf, round2(cpgNi.cf + bfNi.cf));
  function revStaysOnNi(got: ReturnType<typeof cashFlowAndPlNi>) {
    assert.ok(codesOn(got.stmt, "ni").indexOf("REV") >= 0);
    assert.equal(codesOn(got.stmt, "op_asset_other").indexOf("REV"), -1);
    assert.equal(lineById(got.stmt, "ni") && round2(lineById(got.stmt, "ni")!.amount), got.cf);
  }
  revStaysOnNi(cpgNi);
  revStaysOnNi(bfNi);
  revStaysOnNi(combined);
});

test("filing REV as Balance Sheet (the combined group-join collision) makes CF NI diverge from P&L", function () {
  const rows = [
    src({ tenantId: "cpg", glNum: "41000000", groupCode: "REV", reports: "Balance Sheet", bals: ytdBals(-900) }),
    src({ tenantId: "cpg", glNum: "51000000", groupCode: "COS", reports: "P&L Statement", bals: ytdBals(300) }),
  ];
  const got = cashFlowAndPlNi(rows);
  assert.equal(got.pl, 600);
  assert.notEqual(got.cf, got.pl);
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

test("CURASTS cash GLs (Inform CPG/BF) are beginning/ending cash, not $0", function () {
  assert.equal(looksLikeInformCashAccount("CURASTS", "CASH in Bank - German American 6144", "10400000"), true);
  assert.equal(looksLikeInformCashAccount("CURASTS", "German American Sweep 8002", "10100000"), true);
  assert.equal(looksLikeInformCashAccount("CURASTS", "MARKET SMART ACCT - German American 5212", "11000000"), true);
  assert.equal(looksLikeInformCashAccount("CURASTS", "PETTY CASH", "10300000"), true);
  assert.equal(looksLikeInformCashAccount("CURASTS", "ACCOUNTS RECEIVABLE-TRADE", "12000000"), false);
  assert.equal(looksLikeInformCashAccount("CURASTS", "INVENTORY", "13000000"), false);
  assert.equal(looksLikeInformCashAccount("REV", "CASH DISCOUNTS", "48000000"), false);
  assert.equal(cashFlowRole("CURASTS", "BS", null, "10400000", "CASH in Bank - German American 6144"), "cash");

  const periods = [
    period({
      glNum: "10400000",
      groupCode: "CURASTS",
      statement: "BS",
      fiscalYear: "25",
      period: 12,
      endDate: "2025-12-31",
      endBal: 62738.06,
      glDesc: "CASH in Bank - German American 6144",
    }),
    period({
      glNum: "10400000",
      groupCode: "CURASTS",
      statement: "BS",
      fiscalYear: "26",
      period: 12,
      endDate: "2026-12-31",
      endBal: 612675.53,
      glDesc: "CASH in Bank - German American 6144",
    }),
    period({
      glNum: "4000",
      groupCode: "REV",
      statement: "IS",
      fiscalYear: "26",
      period: 12,
      endDate: "2026-12-31",
      amount: 100,
    }),
  ];
  const stmt = buildCashFlowStatement(periods, 2026, 12);
  assert.ok(stmt);
  assert.equal(stmt.beginCash, 62738.06);
  assert.equal(stmt.endCash, 612675.53);
  assert.equal(round2(stmt.beginCash + stmt.netChange), stmt.endCash);
  assert.ok(stmt.beginCash !== 0);
  assert.ok(stmt.endCash !== 0);
});

test("cash-flow Ops/Inv/Fin and NI respect the as-of month when monthly BS and IS change", function () {
  const periods = [
    period({ glNum: "10400000", groupCode: "CURASTS", statement: "BS", fiscalYear: "25", period: 12, endDate: "2025-12-31", endBal: 100, glDesc: "CASH IN BANK" }),
    period({ glNum: "12000000", groupCode: "CURASTS", statement: "BS", fiscalYear: "25", period: 12, endDate: "2025-12-31", endBal: 50, glDesc: "ACCOUNTS RECEIVABLE-TRADE" }),
    period({ glNum: "4000", groupCode: "REV", statement: "IS", fiscalYear: "26", period: 9, endDate: "2026-09-30", amount: 20 }),
    period({ glNum: "10400000", groupCode: "CURASTS", statement: "BS", fiscalYear: "26", period: 9, endDate: "2026-09-30", endBal: 120, glDesc: "CASH IN BANK" }),
    period({ glNum: "12000000", groupCode: "CURASTS", statement: "BS", fiscalYear: "26", period: 9, endDate: "2026-09-30", endBal: 80, glDesc: "ACCOUNTS RECEIVABLE-TRADE" }),
    period({ glNum: "4000", groupCode: "REV", statement: "IS", fiscalYear: "26", period: 12, endDate: "2026-12-31", amount: 20 }),
    period({ glNum: "10400000", groupCode: "CURASTS", statement: "BS", fiscalYear: "26", period: 12, endDate: "2026-12-31", endBal: 140, glDesc: "CASH IN BANK" }),
    period({ glNum: "12000000", groupCode: "CURASTS", statement: "BS", fiscalYear: "26", period: 12, endDate: "2026-12-31", endBal: 90, glDesc: "ACCOUNTS RECEIVABLE-TRADE" }),
  ];
  const sept = buildCashFlowStatement(periods, 2026, 9);
  const year = buildCashFlowStatement(periods, 2026, 12);
  assert.ok(sept && year);
  assert.equal(sept.asOf, "2026-09");
  assert.equal(year.asOf, "2026-12");
  assert.equal(sept.endCash, 120);
  assert.equal(year.endCash, 140);
  assert.equal(sept.netIncome, 20);
  assert.equal(year.netIncome, 40);
  assert.notEqual(sept.operating, year.operating);
  assert.equal(sept.beginCash, 100);
  assert.equal(year.beginCash, 100);
  assert.equal(round2(sept.beginCash + sept.netChange), sept.endCash);
  assert.equal(round2(year.beginCash + year.netChange), year.endCash);
});

test("Inform OE/GAE depreciation expense is an operating add-back, not investing", function () {
  assert.equal(looksLikeInformDepreciation("DEPRECIATION EXPENSE"), true);
  assert.equal(looksLikeInformDepreciation("LESS ACCUMULATED DEPRECIATION"), true);
  assert.equal(looksLikeInformDepreciation("LESS ACCUMULATED AMORTIZATION"), true);
  assert.equal(looksLikeInformDepreciation("Amortization Expense"), true);
  assert.equal(looksLikeInformDepreciation("ACCOUNTS RECEIVABLE-TRADE"), false);
  assert.equal(cashFlowRole("OE", "IS", null, "62200000", "DEPRECIATION EXPENSE"), "depreciation");
  assert.equal(cashFlowRole("FIXASTS", "BS", null, "22000000", "LESS ACCUMULATED DEPRECIATION"), "depreciation");
  assert.equal(cashFlowRole("OTHASTS", "BS", null, "24900000", "LESS ACCUMULATED AMORTIZATION"), "depreciation");

  const periods = [
    period({ glNum: "10400000", groupCode: "CURASTS", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: 1000, glDesc: "CASH IN BANK" }),
    period({ glNum: "21600000", groupCode: "FIXASTS", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: 49129, glDesc: "VEHICLES" }),
    period({ glNum: "22000000", groupCode: "FIXASTS", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: -169996, glDesc: "LESS ACCUMULATED DEPRECIATION" }),
    period({ glNum: "24900000", groupCode: "OTHASTS", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: -663743, glDesc: "LESS ACCUMULATED AMORTIZATION" }),
    period({ glNum: "10400000", groupCode: "CURASTS", statement: "BS", fiscalYear: "26", endDate: "2026-12-31", endBal: 1000, glDesc: "CASH IN BANK" }),
    period({ glNum: "21600000", groupCode: "FIXASTS", statement: "BS", fiscalYear: "26", endDate: "2026-12-31", endBal: 49129, glDesc: "VEHICLES" }),
    period({ glNum: "22000000", groupCode: "FIXASTS", statement: "BS", fiscalYear: "26", endDate: "2026-12-31", endBal: -173005.9, glDesc: "LESS ACCUMULATED DEPRECIATION" }),
    period({ glNum: "24900000", groupCode: "OTHASTS", statement: "BS", fiscalYear: "26", endDate: "2026-12-31", endBal: -681682, glDesc: "LESS ACCUMULATED AMORTIZATION" }),
    period({ glNum: "62200000", groupCode: "OE", statement: "IS", fiscalYear: "26", endDate: "2026-12-31", amount: 20948.9, glDesc: "DEPRECIATION EXPENSE" }),
  ];
  const stmt = buildCashFlowStatement(periods, 2026, 12);
  assert.ok(stmt);
  assert.equal(stmt.depreciation, 20948.9);
  assert.equal(stmt.netIncome, -20948.9);
  const dep = lineById(stmt, "dep");
  assert.ok(dep);
  assert.equal(dep.amount, 20948.9);
  assert.equal(stmt.investing, 0);
  assert.equal(stmt.operating, 0);
  const roll = cashFlowCashRecon(stmt.beginCash, stmt.operating, stmt.investing, stmt.financing, stmt.endCash);
  assert.equal(roll.ties, true);
  assert.equal(stmt.ties, true);
});

test("Inform SE dividends are YTD financing, not a skipped $200k residual", function () {
  assert.equal(looksLikeInformDividendOrDraw("DIVIDENDS"), true);
  assert.equal(looksLikeInformDividendOrDraw("DIVIDEND INCOME"), false);
  assert.equal(cashFlowRole("SE", "BS", null, "35800000", "DIVIDENDS"), "finance");
  assert.equal(cashFlowRole("SE", "BS", null, "35600000", "RETAINED EARNINGS"), "equity_skip");

  const periods = [
    period({ glNum: "10400000", groupCode: "CURASTS", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: 2620501.75, glDesc: "CASH in Bank" }),
    period({ glNum: "35600000", groupCode: "SE", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: -4003138.42, glDesc: "RETAINED EARNINGS" }),
    period({
      glNum: "35800000",
      groupCode: "SE",
      statement: "BS",
      fiscalYear: "25",
      endDate: "2025-12-31",
      endBal: presentAmount(150000, "SE", "BS"),
      glDesc: "DIVIDENDS",
    }),
    period({ glNum: "10400000", groupCode: "CURASTS", statement: "BS", fiscalYear: "26", endDate: "2026-09-30", endBal: 2420501.75, glDesc: "CASH in Bank", period: 9 }),
    period({ glNum: "35600000", groupCode: "SE", statement: "BS", fiscalYear: "26", endDate: "2026-09-30", endBal: -4685790.39, glDesc: "RETAINED EARNINGS", period: 9 }),
    period({
      glNum: "35800000",
      groupCode: "SE",
      statement: "BS",
      fiscalYear: "26",
      endDate: "2026-09-30",
      endBal: presentAmount(200000, "SE", "BS"),
      glDesc: "DIVIDENDS",
      period: 9,
    }),
    period({ glNum: "10400000", groupCode: "CURASTS", statement: "BS", fiscalYear: "26", endDate: "2026-12-31", endBal: 2420501.75, glDesc: "CASH in Bank" }),
    period({ glNum: "35600000", groupCode: "SE", statement: "BS", fiscalYear: "26", endDate: "2026-12-31", endBal: -4685790.39, glDesc: "RETAINED EARNINGS" }),
    period({
      glNum: "35800000",
      groupCode: "SE",
      statement: "BS",
      fiscalYear: "26",
      endDate: "2026-12-31",
      endBal: presentAmount(200000, "SE", "BS"),
      glDesc: "DIVIDENDS",
    }),
  ];
  const sept = buildCashFlowStatement(periods, 2026, 9);
  const year = buildCashFlowStatement(periods, 2026, 12);
  assert.ok(sept && year);
  assert.equal(sept.financing, -200000);
  assert.equal(year.financing, -200000);
  assert.equal(year.prior && year.prior.financing, -150000);
  const distrib = lineById(sept, "distrib");
  assert.ok(distrib);
  assert.equal(distrib.amount, -200000);
  assert.match(distrib.label, /Owner distributions/);
  assert.equal(lineById(sept, "opbaleq"), null);
  const septRoll = cashFlowCashRecon(sept.beginCash, sept.operating, sept.investing, sept.financing, sept.endCash);
  const yearRoll = cashFlowCashRecon(year.beginCash, year.operating, year.investing, year.financing, year.endCash);
  assert.equal(septRoll.ties, true);
  assert.equal(yearRoll.ties, true);
});

function heldBals(value: number): number[] {
  const bals: number[] = [];
  for (let i = 0; i < 12; i++) bals.push(value);
  return bals;
}

function fromPeriodBals(periodNo: number, value: number): number[] {
  const bals: number[] = [];
  for (let i = 1; i <= 12; i++) bals.push(i >= periodNo ? value : 0);
  return bals;
}

/** Warehouse-signed CPG Sep books: 2,620,501.75 + 198,762.41 - 713,650.85 - 826,751.49 = 1,278,861.82. */
function cpgSepTieOutRows(): GlBalanceSourceRow[] {
  return [
    src({
      tenantId: "cpg",
      glNum: "10400000",
      glDesc: "CASH in Bank",
      groupCode: "CURASTS",
      reports: "Balance Sheet",
      fiscalYear: "25",
      bals: heldBals(2620501.75),
    }),
    src({
      tenantId: "cpg",
      glNum: "35800000",
      glDesc: "DIVIDENDS",
      groupCode: "SE",
      reports: "Balance Sheet",
      fiscalYear: "25",
      bals: heldBals(150000),
    }),
    src({
      tenantId: "cpg",
      glNum: "31970000",
      glDesc: "N/P German American",
      groupCode: "LTLIA",
      reports: "Balance Sheet",
      fiscalYear: "25",
      bals: fromPeriodBals(12, -626751.49),
    }),
    src({
      tenantId: "cpg",
      glNum: "22000000",
      glDesc: "EQUIPMENT",
      groupCode: "FIXASTS",
      reports: "Balance Sheet",
      fiscalYear: "25",
      bals: heldBals(0),
    }),
    src({
      tenantId: "cpg",
      glNum: "10400000",
      glDesc: "CASH in Bank",
      groupCode: "CURASTS",
      reports: "Balance Sheet",
      fiscalYear: "26",
      bals: fromPeriodBals(9, 1278861.82),
    }),
    src({
      tenantId: "cpg",
      glNum: "35800000",
      glDesc: "DIVIDENDS",
      groupCode: "SE",
      reports: "Balance Sheet",
      fiscalYear: "26",
      bals: fromPeriodBals(9, 200000),
    }),
    src({
      tenantId: "cpg",
      glNum: "31970000",
      glDesc: "N/P German American",
      groupCode: "LTLIA",
      reports: "Balance Sheet",
      fiscalYear: "26",
      bals: heldBals(0),
    }),
    src({
      tenantId: "cpg",
      glNum: "22000000",
      glDesc: "EQUIPMENT",
      groupCode: "FIXASTS",
      reports: "Balance Sheet",
      fiscalYear: "26",
      bals: fromPeriodBals(9, 713650.85),
    }),
    src({
      tenantId: "cpg",
      glNum: "41000000",
      glDesc: "SALES",
      groupCode: "REV",
      reports: "P&L Statement",
      fiscalYear: "26",
      bals: fromPeriodBals(9, -198762.41),
    }),
  ];
}

function bfSepTieOutRows(): GlBalanceSourceRow[] {
  return [
    src({
      tenantId: "bf",
      glNum: "10400000",
      glDesc: "CASH IN BANK",
      groupCode: "CURASTS",
      reports: "Balance Sheet",
      fiscalYear: "25",
      bals: heldBals(500),
    }),
    src({
      tenantId: "bf",
      glNum: "22000000",
      glDesc: "LESS ACCUMULATED DEPRECIATION",
      groupCode: "FIXASTS",
      reports: "Balance Sheet",
      fiscalYear: "25",
      bals: heldBals(-100),
    }),
    src({
      tenantId: "bf",
      glNum: "10400000",
      glDesc: "CASH IN BANK",
      groupCode: "CURASTS",
      reports: "Balance Sheet",
      fiscalYear: "26",
      bals: heldBals(500),
    }),
    src({
      tenantId: "bf",
      glNum: "22000000",
      glDesc: "LESS ACCUMULATED DEPRECIATION",
      groupCode: "FIXASTS",
      reports: "Balance Sheet",
      fiscalYear: "26",
      bals: heldBals(-120),
    }),
    src({
      tenantId: "bf",
      glNum: "62200000",
      glDesc: "DEPRECIATION EXPENSE",
      groupCode: "OE",
      reports: "Income Statement",
      fiscalYear: "26",
      bals: fromPeriodBals(9, 20),
    }),
  ];
}

test("CPG Sep residual is 0 and financing is -826751.49 after the dividend outflow", function () {
  const periods = periodsFromGlBalanceRows(cpgSepTieOutRows(), 2026, 2).periods;
  const sept = buildCashFlowStatement(periods, 2026, 9);
  assert.ok(sept);
  assert.equal(sept.beginCash, 2620501.75);
  assert.equal(sept.endCash, 1278861.82);
  assert.equal(sept.operating, 198762.41);
  assert.equal(sept.investing, -713650.85);
  assert.equal(sept.financing, -826751.49);
  const distrib = lineById(sept, "distrib");
  assert.ok(distrib);
  assert.equal(distrib.amount, -200000);
  assert.equal(lineById(sept, "opbaleq"), null);
  const roll = cashFlowCashRecon(sept.beginCash, sept.operating, sept.investing, sept.financing, sept.endCash);
  assert.equal(roll.ties, true);
  assert.equal(sept.ties, true);
  assert.equal(sept.tieDiff, 0);
  assert.equal(sept.prior && sept.prior.financing, -150000);
});

test("combined CPG+BF residual is 0 on Sept and no-month views", function () {
  const cpgPeriods = periodsFromGlBalanceRows(cpgSepTieOutRows(), 2026, 2).periods;
  const bfPeriods = periodsFromGlBalanceRows(bfSepTieOutRows(), 2026, 2).periods;
  const views: Array<number | null> = [9, null];
  for (let i = 0; i < views.length; i++) {
    const month = views[i];
    const cpg = buildCashFlowStatement(cpgPeriods, 2026, month);
    const bf = buildCashFlowStatement(bfPeriods, 2026, month);
    assert.ok(cpg && bf);
    const merged = mergeCashFlowStatements([
      { tag: "cpg", statement: cpg },
      { tag: "bf", statement: bf },
    ]);
    const cpgRoll = cashFlowCashRecon(cpg.beginCash, cpg.operating, cpg.investing, cpg.financing, cpg.endCash);
    const bfRoll = cashFlowCashRecon(bf.beginCash, bf.operating, bf.investing, bf.financing, bf.endCash);
    const combinedRoll = cashFlowCashRecon(
      merged.beginCash,
      merged.operating,
      merged.investing,
      merged.financing,
      merged.endCash
    );
    assert.equal(cpgRoll.ties, true, "cpg month=" + String(month));
    assert.equal(bfRoll.ties, true, "bf month=" + String(month));
    assert.equal(combinedRoll.ties, true, "combined month=" + String(month));
    assert.equal(merged.tieDiff, 0, "combined residual month=" + String(month));
    assert.equal(cpg.financing, -826751.49, "cpg financing month=" + String(month));
  }
});

test("no-month cash flow labels the as-of as to date", function () {
  const periods = [
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "25", endDate: "2025-12-31", endBal: 100 }),
    period({ glNum: "4000", groupCode: "REV", statement: "IS", fiscalYear: "26", period: 9, endDate: "2026-09-30", amount: 8 }),
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "26", period: 9, endDate: "2026-09-30", endBal: 108 }),
    period({ glNum: "4000", groupCode: "REV", statement: "IS", fiscalYear: "26", period: 10, endDate: "2026-10-31", amount: 5 }),
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", fiscalYear: "26", period: 10, endDate: "2026-10-31", endBal: 113 }),
  ];
  const toDate = buildCashFlowStatement(periods, 2026, null);
  assert.ok(toDate);
  assert.equal(toDate.asOfLabel, "Oct 2026 (to date)");
  assert.match(toDate.comparisons.legend, /YTD through Oct 2026 \(to date\)/);
  const sept = buildCashFlowStatement(periods, 2026, 9);
  assert.ok(sept);
  assert.equal(sept.asOfLabel, "Sep 2026");
  assert.match(sept.comparisons.legend, /YTD through Sep 2026/);
  assert.equal(/\(to date\)/.test(sept.asOfLabel), false);
});
