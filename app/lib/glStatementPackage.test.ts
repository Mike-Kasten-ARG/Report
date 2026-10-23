import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { buildCashFlowStatement } from "./glCashFlow";
import type { GlPeriod } from "./glLib";
import { buildStatement, type StatementLineRow } from "./glStatement";
import {
  cashFlowHasDeliverableData,
  statementHasDeliverableData,
  statementPackageFilename,
  statementPackageReadiness,
  statementPackageScopeLabel,
} from "./glStatementPackage";
import { buildStatementPackagePdf, buildStatementPdf } from "./glStatementPdf";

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

function samplePeriods(): GlPeriod[] {
  return [
    period({
      glNum: "1000",
      groupCode: "B CASH",
      statement: "BS",
      period: 12,
      fiscalYear: "25",
      endDate: "2025-12-31",
      endBal: 80,
      amount: 5,
    }),
    period({
      glNum: "2000",
      groupCode: "B AP",
      statement: "BS",
      period: 12,
      fiscalYear: "25",
      endDate: "2025-12-31",
      endBal: 80,
      amount: 2,
    }),
    period({
      glNum: "4000",
      groupCode: "PSI",
      statement: "IS",
      period: 12,
      fiscalYear: "25",
      endDate: "2025-12-31",
      amount: 90,
      endBal: 1000,
    }),
    period({
      glNum: "1000",
      groupCode: "B CASH",
      statement: "BS",
      period: 12,
      fiscalYear: "26",
      endDate: "2026-12-31",
      endBal: 150,
      amount: 10,
    }),
    period({
      glNum: "2000",
      groupCode: "B AP",
      statement: "BS",
      period: 12,
      fiscalYear: "26",
      endDate: "2026-12-31",
      endBal: 150,
      amount: 1,
    }),
    period({
      glNum: "4000",
      groupCode: "PSI",
      statement: "IS",
      period: 12,
      fiscalYear: "26",
      endDate: "2026-12-31",
      amount: 100,
      endBal: 1200,
    }),
    period({
      glNum: "5000",
      groupCode: "COS",
      statement: "IS",
      period: 12,
      fiscalYear: "26",
      endDate: "2026-12-31",
      amount: 40,
      endBal: 400,
    }),
  ];
}

test("empty statements and missing cash flow block a PDF package", function () {
  const emptyPl = buildStatement({ kind: "pl", periods: [], year: 2026, month: 12 });
  const emptyBs = buildStatement({ kind: "bs", periods: [], year: 2026, month: 12 });
  assert.equal(statementHasDeliverableData(emptyPl), false);
  assert.equal(statementHasDeliverableData(emptyBs), false);
  assert.equal(cashFlowHasDeliverableData(null), false);
  const blocked = statementPackageReadiness({ periodCount: 0, pl: emptyPl, bs: emptyBs, cashFlow: null });
  assert.equal(blocked.ok, false);
  if (!blocked.ok) {
    assert.ok(blocked.missing.indexOf("periods") >= 0);
    assert.match(blocked.error, /No GL periods/);
    assert.doesNotMatch(blocked.error, /\$0\.00/);
  }
});

test("package readiness requires P&L, balance sheet, and cash flow activity", function () {
  const periods = samplePeriods();
  const pl = buildStatement({ kind: "pl", periods: periods, year: 2026, month: 12 });
  const bs = buildStatement({ kind: "bs", periods: periods, year: 2026, month: 12 });
  const cf = buildCashFlowStatement(periods, 2026, 12);
  assert.equal(statementHasDeliverableData(pl), true);
  assert.equal(statementHasDeliverableData(bs), true);
  assert.equal(cashFlowHasDeliverableData(cf), true);
  const ready = statementPackageReadiness({ periodCount: periods.length, pl: pl, bs: bs, cashFlow: cf });
  assert.equal(ready.ok, true);
  if (ready.ok) {
    assert.equal(ready.asOf.year, 2026);
    assert.equal(ready.asOf.period, 12);
    assert.equal(statementPackageFilename(ready.asOf), "financial-statements-FY2026-P12.pdf");
  }
  const missingCf = statementPackageReadiness({ periodCount: periods.length, pl: pl, bs: bs, cashFlow: null });
  assert.equal(missingCf.ok, false);
  if (!missingCf.ok) {
    assert.deepEqual(missingCf.missing, ["cf"]);
    assert.match(missingCf.error, /Cash Flow/);
  }
});

test("statements PDF package is multi-page with tenant, period, and all three statements", function () {
  const periods = samplePeriods();
  const pl = buildStatement({ kind: "pl", periods: periods, year: 2026, month: 12, layoutName: "Ask Mike P&L", savedLayout: true });
  const bs = buildStatement({ kind: "bs", periods: periods, year: 2026, month: 12, layoutName: "Ask Mike Balance Sheet" });
  const cf = buildCashFlowStatement(periods, 2026, 12);
  assert.ok(cf);
  const pdf = buildStatementPackagePdf({
    pl: pl,
    bs: bs,
    cashFlow: cf,
    tenantName: "Demo Co",
    companyTag: "demo",
    generatedAt: "2026-09-19",
  });
  const text = pdf.toString("latin1");
  assert.equal(text.slice(0, 8), "%PDF-1.4");
  assert.equal(text.indexOf("%%EOF") >= 0, true);
  assert.ok(/\/Count [4-9]\b/.test(text) || /\/Count [1-9][0-9]+\b/.test(text));
  assert.ok(text.indexOf("PROFIT") >= 0);
  assert.ok(text.indexOf("BALANCE SHEET") >= 0);
  assert.ok(text.indexOf("CASH FLOW") >= 0);
  assert.ok(text.indexOf("Mo") >= 0);
  assert.ok(text.indexOf("YTD") >= 0);
  assert.ok(text.indexOf("FY 2026 P12") >= 0);
  assert.ok(text.indexOf("Demo Co") >= 0);
  assert.ok(text.indexOf("Ask Mike P&L") >= 0 || text.indexOf("Ask Mike P&") >= 0);
  assert.ok(text.indexOf("Page 1 of ") >= 0);
  assert.ok(text.indexOf("/Helvetica") >= 0);
  assert.ok(text.indexOf("Product sales") >= 0);
  assert.equal(statementPackageScopeLabel({ tenantName: "Demo Co", companyTag: "demo" }), "Demo Co · demo");
});

test("single-statement PDF paginates instead of dropping overflow lines", function () {
  const base = buildStatement({ kind: "pl", periods: samplePeriods(), year: 2026, month: 12 });
  const extra: StatementLineRow[] = [];
  for (let i = 0; i < 80; i++) {
    extra.push({
      id: "pad-" + i,
      label: "Overflow line " + i,
      kind: "line",
      sectionId: "other",
      indent: 1,
      money: {
        current: i + 1,
        ytd: (i + 1) * 10,
        priorYear: i,
        budget: null,
        variance: i + 1 - i,
        variancePct: null,
        vsBudget: null,
        vsBudgetPct: null,
        last12: 0,
      },
      accountCount: 0,
    });
  }
  const built = Object.assign({}, base, { lines: base.lines.concat(extra) });
  const pdf = buildStatementPdf(built, { tenantName: "Demo Co" });
  const text = pdf.toString("latin1");
  assert.equal(text.slice(0, 8), "%PDF-1.4");
  assert.ok(/\/Count [2-9]\b/.test(text) || /\/Count [1-9][0-9]+\b/.test(text));
  assert.ok(text.indexOf("Overflow line 0") >= 0);
  assert.ok(text.indexOf("Overflow line 79") >= 0);
  assert.ok(text.indexOf("Demo Co") >= 0);
});

test("GL statement surfaces expose one PDF package control on the shared query suffix", function () {
  const view = read("app/components/GlStatementView.tsx");
  const cash = read("app/gl-dash/cash-flow/page.tsx");
  const button = read("app/components/GlStatementPackageButton.tsx");
  const route = read("app/api/gl/statements/package/route.ts");
  assert.match(view, /GlStatementPackageButton/);
  assert.match(view, /querySuffix/);
  assert.match(cash, /GlStatementPackageButton/);
  assert.match(cash, /query\.suffix/);
  assert.match(button, /Download PDF package/);
  assert.match(button, /Download Excel package/);
  assert.match(button, /\/api\/gl\/statements\/package/);
  assert.match(button, /format.*xlsx/);
  assert.match(button, /Building PDF/);
  assert.match(button, /Building Excel/);
  assert.match(button, /role="alert"/);
  assert.match(route, /loadStatementPackage/);
  assert.match(route, /loadStatementPackageBudget/);
  assert.match(route, /statementPackageReadiness/);
  assert.match(route, /buildStatementPackagePdf/);
  assert.match(route, /buildStatementPackageXlsx/);
  assert.match(route, /EXPORT_GL_STATEMENT_PACKAGE/);
  assert.doesNotMatch(route, /ALTER TABLE/);
  assert.doesNotMatch(route, /nte_/);
});
