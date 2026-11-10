import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import type { GlPeriod } from "./glLib";
import { buildStatement, defaultLayoutFor } from "./glStatement";
import {
  catalogReportingPeriods,
  parseReportingPeriodQuery,
  resolveReportingPeriod,
} from "./financial-reporting";
import {
  emptyToNullBranch,
  filterPeriodsForScope,
  matchesStatementBranch,
  normalizeGlBranchKey,
  parseStatementScope,
  parseStatementScopeFromSearch,
  resolveStatementScope,
  statementScopeChip,
} from "./glStatementScope";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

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
    branch: partial.branch || "",
  };
}

test("sidebar All / empty / Unknown is consolidated company", function () {
  assert.equal(emptyToNullBranch(""), null);
  assert.equal(emptyToNullBranch("all"), null);
  assert.equal(emptyToNullBranch("Unknown"), null);
  const scope = parseStatementScope("all");
  assert.equal(scope.kind, "consolidated");
  assert.equal(scope.branch, null);
  assert.equal(scope.label, "Consolidated company");
  assert.equal(scope.applied, true);
  assert.equal(statementScopeChip(scope), "Consolidated");
});

test("sidebar branch chip becomes branch scope", function () {
  const scope = parseStatementScope("01");
  assert.equal(scope.kind, "branch");
  assert.equal(scope.branch, "01");
  assert.equal(scope.label, "Branch 01");
  assert.equal(parseStatementScopeFromSearch(new URLSearchParams("branch=02")).branch, "02");
});

test("numeric GL suffix matches padded invoice branch codes", function () {
  assert.equal(normalizeGlBranchKey("1"), "01");
  assert.equal(normalizeGlBranchKey("01"), "01");
  assert.equal(normalizeGlBranchKey(" 02 "), "02");
  assert.equal(matchesStatementBranch("01", "1"), true);
  assert.equal(matchesStatementBranch("00", "01"), false);
});

test("branch recut keeps only matching suffix rows", function () {
  const rows = [
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", amount: 100, branch: "01" }),
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", amount: 40, branch: "02" }),
    period({ glNum: "1100", groupCode: "B CASH", statement: "BS", endBal: 80, branch: "01" }),
  ];
  const requested = parseStatementScope("01");
  const matched = filterPeriodsForScope(rows, requested);
  assert.equal(matched.length, 2);
  assert.equal(
    matched.every(function (row) {
      return row.branch === "01";
    }),
    true
  );
});

test("P&L and balance-sheet layouts stay identical across consolidated and branch", function () {
  const plIds = defaultLayoutFor("pl").lines.map(function (line) {
    return line.id;
  });
  const bsIds = defaultLayoutFor("bs").lines.map(function (line) {
    return line.id;
  });
  const periods = [
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 12, amount: 80, branch: "01" }),
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 12, amount: 20, branch: "02" }),
    period({ glNum: "5000", groupCode: "COS", statement: "IS", period: 12, amount: 30, branch: "01" }),
    period({ glNum: "1000", groupCode: "B CASH", statement: "BS", period: 12, endBal: 100, branch: "01" }),
    period({ glNum: "2000", groupCode: "B AP", statement: "BS", period: 12, endBal: 50, branch: "01" }),
  ];
  const consolidated = resolveStatementScope(parseStatementScope("all"), periods);
  const branch = resolveStatementScope(parseStatementScope("01"), periods);
  assert.equal(consolidated.scope.kind, "consolidated");
  assert.equal(branch.scope.kind, "branch");
  assert.equal(branch.scope.applied, true);
  assert.equal(branch.periods.length, 4);

  const plAll = buildStatement({ kind: "pl", periods: consolidated.periods, year: 2026, month: 12, scope: consolidated.scope });
  const plBr = buildStatement({ kind: "pl", periods: branch.periods, year: 2026, month: 12, scope: branch.scope });
  const bsAll = buildStatement({ kind: "bs", periods: consolidated.periods, year: 2026, month: 12, scope: consolidated.scope });
  const bsBr = buildStatement({ kind: "bs", periods: branch.periods, year: 2026, month: 12, scope: branch.scope });

  assert.deepEqual(
    plAll.lines.map(function (line) {
      return line.id;
    }),
    plIds
  );
  assert.deepEqual(
    plBr.lines.map(function (line) {
      return line.id;
    }),
    plIds
  );
  assert.deepEqual(
    bsAll.lines.map(function (line) {
      return line.id;
    }),
    bsIds
  );
  assert.deepEqual(
    bsBr.lines.map(function (line) {
      return line.id;
    }),
    bsIds
  );

  const salesAll = plAll.lines.find(function (line) {
    return line.id === "sales-product";
  });
  const salesBr = plBr.lines.find(function (line) {
    return line.id === "sales-product";
  });
  assert.equal(salesAll && salesAll.money.current, 100);
  assert.equal(salesBr && salesBr.money.current, 80);
  assert.equal(plAll.scope.label, "Consolidated company");
  assert.equal(plBr.scope.label, "Branch 01");
  assert.equal(bsBr.recon.status, "reconciled");
});

test("GL query suffix and statement chrome keep the sidebar branch filter", function () {
  const querySrc = readFileSync(join(root, "app/lib/useGlQuery.ts"), "utf8");
  const viewSrc = readFileSync(join(root, "app/components/GlStatementView.tsx"), "utf8");
  const loadSrc = readFileSync(join(root, "app/lib/glStatementLoad.ts"), "utf8");
  assert.match(querySrc, /params\.set\("branch", base\.branch\)/);
  assert.match(querySrc, /params\.set\("cal", cal\)/);
  assert.match(querySrc, /params\.set\("periodKey", periodKey\)/);
  assert.match(viewSrc, /data-testid="gl-statement-scope"/);
  assert.match(viewSrc, /ScopeBadge/);
  assert.match(viewSrc, /StatementLayoutPicker/);
  assert.match(loadSrc, /periodAdapter/);
  assert.match(loadSrc, /resolveStatementPeriod/);
  assert.match(loadSrc, /parseFinancialReportScope/);
  assert.match(loadSrc, /resolveStatementScope/);
});

test("Coder 1 period contracts resolve fiscal close for both statement scopes", function () {
  const periods = [
    period({
      glNum: "4000",
      groupCode: "PSI",
      statement: "IS",
      fiscalYear: "26",
      period: 3,
      endDate: "2025-09-30",
      amount: 80,
      branch: "01",
    }),
    period({
      glNum: "4000",
      groupCode: "PSI",
      statement: "IS",
      fiscalYear: "26",
      period: 3,
      endDate: "2025-09-30",
      amount: 20,
      branch: "02",
    }),
  ];
  const catalog = catalogReportingPeriods(periods);
  const query = parseReportingPeriodQuery(new URLSearchParams("year=2026&month=3&cal=2025-09"));
  const asOf = resolveReportingPeriod(catalog, query);
  assert.ok(asOf);
  assert.equal(asOf && asOf.fiscalYear, 2026);
  assert.equal(asOf && asOf.fiscalPeriod, 3);
  const consolidated = resolveStatementScope(parseStatementScope("all"), periods);
  const branch = resolveStatementScope(parseStatementScope("01"), periods);
  const plAll = buildStatement({
    kind: "pl",
    periods: consolidated.periods,
    year: asOf.fiscalYear,
    month: asOf.fiscalPeriod,
    scope: consolidated.scope,
  });
  const plBr = buildStatement({
    kind: "pl",
    periods: branch.periods,
    year: asOf.fiscalYear,
    month: asOf.fiscalPeriod,
    scope: branch.scope,
  });
  assert.equal(plAll.asOf.year, 2026);
  assert.equal(plAll.asOf.period, 3);
  assert.equal(plBr.asOf.period, 3);
  assert.equal(plAll.scope.kind, "consolidated");
  assert.equal(plBr.scope.kind, "branch");
});

test("branch with no matching ledger suffix stays company-wide and says so", function () {
  const periods = [
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", amount: 100, branch: "00" }),
  ];
  const resolved = resolveStatementScope(parseStatementScope("01"), periods);
  assert.equal(resolved.scope.kind, "consolidated");
  assert.equal(resolved.scope.applied, false);
  assert.equal(resolved.scope.branch, "01");
  assert.equal(resolved.periods.length, 1);
  assert.match(resolved.scope.note, /company-wide/);
  assert.equal(statementScopeChip(resolved.scope), "Consolidated");
});
