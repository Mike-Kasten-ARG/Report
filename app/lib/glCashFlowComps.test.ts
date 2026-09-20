import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import {
  buildCashFlowStatement,
  CASH_FLOW_COMP_COLUMNS,
  cashFlowCompValue,
  cashFlowQuarterIndex,
  cashFlowQuarterStart,
} from "./glCashFlow";
import type { GlPeriod } from "./glLib";
import { buildStatement } from "./glStatement";
import { emptyPackageBudgetComparison, packageBudgetMissingMessage } from "./glStatementPackageBudget";
import { parseStatementPackageBudgetRefQuery, filterPackageBudgetsByRef } from "./glStatementPackageRefs";
import { statementPackageWorkbookSheets } from "./glStatementPackageXlsx";
import { buildCashFlowStatementPdf, buildStatementPackagePdf } from "./glStatementPdf";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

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

function monthRows(
  year: number,
  month: number,
  opts: { cash: number; ap: number; psi: number; fiscalYear?: string }
): GlPeriod[] {
  const end = year + "-" + String(month).padStart(2, "0") + "-" + (month === 2 ? "28" : "30");
  const fy = opts.fiscalYear || String(year).slice(2);
  return [
    period({
      glNum: "1000",
      groupCode: "B CASH",
      statement: "BS",
      fiscalYear: fy,
      period: month,
      endDate: end,
      endBal: opts.cash,
    }),
    period({
      glNum: "2000",
      groupCode: "B AP",
      statement: "BS",
      fiscalYear: fy,
      period: month,
      endDate: end,
      endBal: opts.ap,
    }),
    period({
      glNum: "4000",
      groupCode: "PSI",
      statement: "IS",
      fiscalYear: fy,
      period: month,
      endDate: end,
      amount: opts.psi,
    }),
  ];
}

function fullSpanPeriods() {
  return []
    .concat(monthRows(2025, 9, { cash: 50, ap: 30, psi: 10, fiscalYear: "25" }))
    .concat(monthRows(2025, 10, { cash: 60, ap: 40, psi: 15, fiscalYear: "25" }))
    .concat(monthRows(2025, 11, { cash: 70, ap: 50, psi: 20, fiscalYear: "25" }))
    .concat(monthRows(2025, 12, { cash: 80, ap: 80, psi: 45, fiscalYear: "25" }))
    .concat(monthRows(2026, 9, { cash: 90, ap: 90, psi: 20 }))
    .concat(monthRows(2026, 10, { cash: 110, ap: 100, psi: 25 }))
    .concat(monthRows(2026, 11, { cash: 130, ap: 120, psi: 30 }))
    .concat(monthRows(2026, 12, { cash: 150, ap: 150, psi: 25 }));
}

function lineById(cf: NonNullable<ReturnType<typeof buildCashFlowStatement>>, id: string) {
  const lines = (cf.comparisons && cf.comparisons.lines) || [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].id === id) return lines[i];
  }
  return null;
}

test("quarter helpers map calendar months onto Q1-Q4", function () {
  assert.equal(cashFlowQuarterStart(1), 1);
  assert.equal(cashFlowQuarterStart(3), 1);
  assert.equal(cashFlowQuarterStart(10), 10);
  assert.equal(cashFlowQuarterStart(12), 10);
  assert.equal(cashFlowQuarterIndex(12), 4);
  assert.deepEqual(
    CASH_FLOW_COMP_COLUMNS.map(function (col) {
      return col.id;
    }),
    ["month", "quarter", "ytd", "priorYear"]
  );
});

test("cash flow Mo / Q / YTD / PY windows use distinct GL spans and do not invent PY", function () {
  const cf = buildCashFlowStatement(fullSpanPeriods(), 2026, 12);
  assert.ok(cf);
  assert.ok(cf.comparisons);
  assert.equal(cf.comparisons.windows.month.present, true);
  assert.equal(cf.comparisons.windows.quarter.present, true);
  assert.equal(cf.comparisons.windows.ytd.present, true);
  assert.equal(cf.comparisons.windows.priorYear.present, true);
  assert.match(cf.comparisons.legend, /Mo =/);
  assert.match(cf.comparisons.legend, /Q4 2026/);
  assert.match(cf.comparisons.legend, /PY =/);

  const begin = lineById(cf, "begin-cash");
  const end = lineById(cf, "end-cash");
  const net = lineById(cf, "net-change");
  const ni = lineById(cf, "ni");
  assert.ok(begin && end && net && ni);
  assert.equal(begin.money.month, 130);
  assert.equal(begin.money.quarter, 90);
  assert.equal(begin.money.ytd, 80);
  assert.equal(end.money.month, 150);
  assert.equal(end.money.quarter, 150);
  assert.equal(end.money.ytd, 150);
  assert.equal(net.money.month, 20);
  assert.equal(net.money.quarter, 60);
  assert.equal(net.money.ytd, 70);
  assert.equal(ni.money.month, 25);
  assert.equal(ni.money.quarter, 80);
  assert.equal(ni.money.ytd, 100);
  assert.equal(ni.money.priorYear, 90);
  assert.notEqual(ni.money.month, ni.money.quarter);
  assert.notEqual(ni.money.quarter, ni.money.ytd);
  assert.notEqual(ni.money.ytd, ni.money.priorYear);

  const yearOnly = buildCashFlowStatement(
    []
      .concat(monthRows(2026, 11, { cash: 130, ap: 120, psi: 30 }))
      .concat(monthRows(2026, 12, { cash: 150, ap: 150, psi: 25 })),
    2026,
    12
  );
  assert.ok(yearOnly);
  assert.equal(yearOnly.comparisons.windows.priorYear.present, false);
  const pyNi = lineById(yearOnly, "ni");
  assert.equal(pyNi && pyNi.money.priorYear, null);
  assert.match(yearOnly.comparisons.missingNote || "", /not invented/);
  assert.equal(cashFlowCompValue(pyNi && pyNi.money, "priorYear"), null);
});

test("customer-delivery PDF and Excel cash flow print Mo/Q/YTD/PY and leave missing PY blank", function () {
  const periods = fullSpanPeriods();
  const pl = buildStatement({ kind: "pl", periods: periods, year: 2026, month: 12, layoutName: "Ask Mike P&L" });
  const bs = buildStatement({ kind: "bs", periods: periods, year: 2026, month: 12, layoutName: "Ask Mike Balance Sheet" });
  const cf = buildCashFlowStatement(periods, 2026, 12);
  assert.ok(cf);
  const pdf = buildStatementPackagePdf({
    pl: pl,
    bs: bs,
    cashFlow: cf,
    tenantName: "Demo Co",
    companyTag: "demo",
    generatedAt: "2026-09-20",
  });
  const text = pdf.toString("latin1");
  assert.equal(text.slice(0, 8), "%PDF-1.4");
  assert.ok(text.indexOf("CASH FLOW") >= 0);
  assert.ok(text.indexOf("Mo / Q / YTD / PY") >= 0 || text.indexOf("Mo / Q / YTD / PY") >= 0);
  assert.ok(text.indexOf("Mo") >= 0);
  assert.ok(text.indexOf("YTD") >= 0);
  assert.ok(text.indexOf("PY") >= 0);
  assert.ok(text.indexOf("Beginning cash") >= 0);
  assert.equal(text.indexOf("invented 99999"), -1);

  const solo = buildCashFlowStatementPdf(cf, { tenantName: "Demo Co" });
  assert.ok(solo.toString("latin1").indexOf("Mo") >= 0);

  const noPy = buildCashFlowStatement(
    []
      .concat(monthRows(2026, 11, { cash: 130, ap: 120, psi: 30 }))
      .concat(monthRows(2026, 12, { cash: 150, ap: 150, psi: 25 })),
    2026,
    12
  );
  assert.ok(noPy);
  const emptyPdf = buildCashFlowStatementPdf(noPy, { tenantName: "Demo Co" });
  const emptyText = emptyPdf.toString("latin1");
  assert.ok(emptyText.indexOf("not invented") >= 0);
  assert.ok(emptyText.indexOf("Prior-year") >= 0);

  const sheets = statementPackageWorkbookSheets({
    pl: pl,
    bs: bs,
    cashFlow: noPy,
    budget: emptyPackageBudgetComparison(2026, 12, packageBudgetMissingMessage(2026, 12)),
    tenantName: "Demo Co",
  });
  const cfSheet = sheets.filter(function (sheet) {
    return sheet.sheetName === "Cash Flow";
  })[0];
  assert.ok(cfSheet);
  assert.deepEqual(
    cfSheet.columns.map(function (col) {
      return col.key;
    }),
    ["line", "kind", "month", "quarter", "ytd", "priorYear"]
  );
  const niRow = cfSheet.rows.filter(function (row) {
    return String(row.line).indexOf("Net income") >= 0;
  })[0];
  assert.ok(niRow);
  assert.equal(niRow.priorYear, "");
  assert.match(String(cfSheet.note || ""), /Mo \/ Q \/ YTD \/ PY/);
  const coverContents = (sheets[0].rows || []).filter(function (row) {
    return String(row.item || "") === "Contents";
  })[0];
  assert.ok(coverContents, "cover should list package contents");
  assert.match(String(coverContents.value || ""), /Mo\/Q\/YTD\/PY/);
});

test("package query keeps #291 budgetId/version/scope hooks without requiring those columns", function () {
  const refs = parseStatementPackageBudgetRefQuery(
    new URLSearchParams("budgetId=b1&version=forecast&scope=branch&branch=DAL&dept=PSI&account=4000")
  );
  assert.equal(refs.budgetId, "b1");
  assert.equal(refs.version, "forecast");
  assert.equal(refs.scope, "branch");
  assert.equal(refs.branch, "DAL");
  const plain = [
    { id: "b1", name: "FY26", fiscalYear: "2026", status: "active" },
    { id: "b2", name: "FY26 B", fiscalYear: "2026", status: "draft" },
  ];
  assert.deepEqual(filterPackageBudgetsByRef(plain, refs), plain);
  const withKind = [
    { id: "b1", name: "FY26", fiscalYear: "2026", status: "active", versionKind: "original" },
    { id: "b2", name: "FY26", fiscalYear: "2026", status: "draft", versionKind: "forecast" },
  ];
  const filtered = filterPackageBudgetsByRef(withKind, refs);
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, "b2");

  const route = read("app/api/gl/statements/package/route.ts");
  const page = read("app/gl-dash/cash-flow/page.tsx");
  const xlsx = read("app/lib/glStatementPackageXlsx.ts");
  const pdf = read("app/lib/glStatementPdf.ts");
  assert.match(route, /parseBudgetPrefsQuery/);
  assert.match(route, /parseStatementPackageBudgetRefQuery/);
  assert.match(route, /loadStatementPackageBudget/);
  assert.match(page, /CashFlowCompsTable/);
  assert.match(xlsx, /CASH_FLOW_COMP_COLUMNS/);
  assert.match(pdf, /CASH_FLOW_COMP_COLUMNS/);
  assert.doesNotMatch(route, /ALTER TABLE/);
  assert.doesNotMatch(route, /nte_/);
});
