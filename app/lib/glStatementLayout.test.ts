import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { emptyCashFlowComparisons, type CashFlowStatement } from "./glCashFlow";
import { buildStatement } from "./glStatement";
import type { GlPeriod } from "./glLib";
import {
  applyCashFlowLayout,
  defaultCfLayout,
  defaultLayoutForKind,
  moveLayoutLine,
  moveLayoutSection,
  normalizeLayoutDefinition,
  parseStatementLayoutKind,
  setLineHidden,
  setLineSection,
  statementLayoutHref,
  statementLayoutTitle,
} from "./glStatementLayout";
import {
  catalogReportingPeriods,
  parseReportingPeriodQuery,
  resolveReportingPeriod,
  statementCalendarAsOf,
  statementFiscalAsOf,
} from "./glStatement/periodAdapter";
import { FINANCIAL_REPORT_COLUMNS, finishReportValues } from "./glStatement/columnAdapter";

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

test("parseStatementLayoutKind accepts cash flow aliases", function () {
  assert.equal(parseStatementLayoutKind("cf"), "cf");
  assert.equal(parseStatementLayoutKind("Cash Flow"), "cf");
  assert.equal(parseStatementLayoutKind("balance-sheet"), "bs");
  assert.equal(parseStatementLayoutKind("nope"), "pl");
  assert.equal(statementLayoutTitle("cf"), "Cash Flow");
  assert.equal(statementLayoutHref("cf"), "/gl-dash/cash-flow");
});

test("normalizeLayoutDefinition keeps catalog lines and applies hide / order / section", function () {
  const base = defaultLayoutForKind("pl");
  const hidden = normalizeLayoutDefinition("pl", {
    name: "Customer P&L",
    sections: [
      { id: "opex", label: "OpEx" },
      { id: "revenue", label: "Revenue" },
    ],
    lines: [
      { id: "payroll", label: "Wages", kind: "line", sectionId: "opex", indent: 1, hidden: true },
      { id: "sales-product", label: "Product sales", kind: "line", sectionId: "other", indent: 1 },
    ],
  });
  assert.equal(hidden.name, "Customer P&L");
  assert.equal(hidden.sections[0].id, "opex");
  assert.equal(hidden.sections[0].label, "OpEx");
  assert.ok(hidden.sections.some(function (row) { return row.id === "revenue"; }));
  const payroll = hidden.lines.find(function (row) { return row.id === "payroll"; });
  const sales = hidden.lines.find(function (row) { return row.id === "sales-product"; });
  assert.equal(payroll && payroll.hidden, true);
  assert.equal(payroll && payroll.label, "Wages");
  assert.equal(sales && sales.sectionId, "other");
  assert.ok(hidden.lines.some(function (row) { return row.id === "net-income"; }));
  assert.equal(hidden.lines.length, base.lines.length);
});

test("move and hide helpers stay on the catalog", function () {
  const start = defaultLayoutForKind("pl");
  const first = start.lines[0].id;
  const moved = moveLayoutLine(start, first, 1);
  assert.notEqual(moved.lines[0].id, first);
  const hidden = setLineHidden(moved, "discounts", true);
  const discounts = hidden.lines.find(function (row) { return row.id === "discounts"; });
  assert.equal(discounts && discounts.hidden, true);
  const shifted = moveLayoutSection(hidden, "revenue", 1);
  assert.notEqual(shifted.sections[0].id, "revenue");
  const regrouped = setLineSection(shifted, "payroll", "other");
  const payroll = regrouped.lines.find(function (row) { return row.id === "payroll"; });
  assert.equal(payroll && payroll.sectionId, "other");
});

test("buildStatement hides lines from the printed statement but keeps totals", function () {
  const periods = [
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 12, fiscalYear: "26", amount: 100, endBal: 100 }),
    period({ glNum: "5000", groupCode: "COS", statement: "IS", period: 12, fiscalYear: "26", amount: 40, endBal: 40 }),
  ];
  const layout = setLineHidden(defaultLayoutForKind("pl"), "sales-product", true);
  const built = buildStatement({ kind: "pl", periods: periods, year: 2026, month: 12, layout: layout });
  assert.equal(
    built.lines.some(function (row) {
      return row.id === "sales-product";
    }),
    false
  );
  const gp = built.lines.find(function (row) {
    return row.id === "gross-profit";
  });
  assert.equal(gp && gp.money.ytd, 60);
  assert.equal(built.layoutName, "Ask Mike P&L");
});

test("applyCashFlowLayout reorders and hides lines without changing section totals", function () {
  const statement: CashFlowStatement = {
    year: 2026,
    priorYear: 2025,
    asOf: "2026-12",
    asOfLabel: "Dec 2026",
    beginKey: "2025-12",
    beginLabel: "Dec 2025",
    beginCash: 10,
    endCash: 20,
    periodActivity: 10,
    impliedEndCash: 20,
    netChange: 10,
    operating: 8,
    investing: -3,
    financing: 5,
    other: 0,
    netIncome: 8,
    depreciation: 0,
    ties: true,
    tieDiff: 0,
    recon: {
      status: "reconciled",
      label: "RECONCILED",
      note: "Beginning cash + period activity equals ending cash within 0.1%.",
    },
    story: "Cash rose.",
    source: null,
    use: null,
    sections: [
      {
        id: "operating",
        title: "Cash from operations",
        total: 8,
        lines: [
          { id: "ni", label: "Net income", hint: "", amount: 8, begin: 0, end: 8, groups: [] },
          { id: "ar", label: "Accounts receivable", hint: "", amount: 0, begin: 0, end: 0, groups: [] },
        ],
      },
      {
        id: "investing",
        title: "Cash from investing",
        total: -3,
        lines: [{ id: "ppe", label: "Property & equipment", hint: "", amount: -3, begin: 0, end: 0, groups: [] }],
      },
      {
        id: "financing",
        title: "Cash from financing",
        total: 5,
        lines: [{ id: "np", label: "Notes & debt", hint: "", amount: 5, begin: 0, end: 0, groups: [] }],
      },
    ],
    waterfall: [],
    monthly: [],
    prior: null,
    comparisons: emptyCashFlowComparisons(),
  };
  const layout = setLineHidden(defaultCfLayout(), "ar", true);
  const applied = applyCashFlowLayout(statement, layout);
  assert.equal(applied.sections[0].total, 8);
  assert.equal(
    applied.sections[0].lines.some(function (row) {
      return row.id === "ar";
    }),
    false
  );
  assert.ok(
    applied.sections[0].lines.some(function (row) {
      return row.id === "ni";
    })
  );
  assert.equal(applied.recon && applied.recon.status, "reconciled");
  assert.equal(applied.periodActivity, 10);
  assert.equal(applied.impliedEndCash, 20);
});

test("statement chrome keeps a Coder 4 filter slot and does not own branch filters", function () {
  const chrome = readFileSync(join(process.cwd(), "app/components/StatementChrome.tsx"), "utf8");
  assert.match(chrome, /filterSlot/);
  assert.match(chrome, /statement-filter-slot/);
  assert.match(chrome, /Coder 4/);
  assert.match(chrome, /[Cc]onsolidated/);
  const builder = readFileSync(join(process.cwd(), "app/components/StatementBuilder.tsx"), "utf8");
  assert.match(builder, /Statement Builder/);
  assert.doesNotMatch(builder, /company vs branch/i);
});

test("statement UI consumes period data through the Coder 1 adapter", function () {
  const adapter = readFileSync(join(process.cwd(), "app/lib/glStatement/periodAdapter.ts"), "utf8");
  const columns = readFileSync(join(process.cwd(), "app/lib/glStatement/columnAdapter.ts"), "utf8");
  const load = readFileSync(join(process.cwd(), "app/lib/glStatementLoad.ts"), "utf8");
  const cashFlow = readFileSync(join(process.cwd(), "app/api/gl/cash-flow/route.ts"), "utf8");
  assert.match(adapter, /Coder 1/);
  assert.match(adapter, /from "\.\.\/financial-reporting"/);
  assert.match(adapter, /parseReportingPeriodQuery/);
  assert.match(adapter, /catalogReportingPeriods/);
  assert.match(adapter, /resolveReportingPeriod/);
  assert.match(adapter, /ReportingPeriod/);
  assert.match(adapter, /loadGlPeriodsForReporting/);
  assert.doesNotMatch(adapter, /parseGlQuery/);
  assert.doesNotMatch(adapter, /FinancialPeriodSelector/);
  assert.match(columns, /FINANCIAL_REPORT_COLUMNS/);
  assert.match(columns, /finishReportValues/);
  assert.match(columns, /from "\.\.\/financial-reporting"/);
  assert.doesNotMatch(columns, /from "\.\.\/glLib"/);
  assert.match(load, /glStatement\/periodAdapter/);
  assert.match(load, /resolveStatementPeriod/);
  assert.match(load, /statementFiscalAsOf/);
  assert.match(load, /statementCalendarAsOf/);
  assert.match(load, /loadStatementPackage/);
  assert.match(load, /applyCashFlowLayout/);
  assert.doesNotMatch(load, /from "\.\/glLib"/);
  assert.doesNotMatch(load, /parseGlQuery/);
  assert.match(cashFlow, /resolveStatementPeriod/);
  assert.match(cashFlow, /statementCalendarAsOf/);
  assert.doesNotMatch(cashFlow, /parseGlQuery/);
});

test("period adapter uses Coder 1 fiscal for P&L/BS and calendar for cash flow", function () {
  const catalog = catalogReportingPeriods([
    period({
      glNum: "4000",
      groupCode: "PSI",
      statement: "IS",
      fiscalYear: "26",
      period: 1,
      endDate: "2025-07-31",
    }),
  ]);
  const query = parseReportingPeriodQuery(new URLSearchParams("year=2026&month=1"));
  const resolved = resolveReportingPeriod(catalog, query);
  assert.ok(resolved);
  assert.equal(resolved.key, "fy2026-p01");
  assert.deepEqual(statementFiscalAsOf(resolved, query), { year: 2026, month: 1 });
  assert.deepEqual(statementCalendarAsOf(resolved, query), { year: 2025, month: 7 });
  const money = finishReportValues(10, 40, 20);
  assert.equal(money.variance, 20);
  assert.equal(FINANCIAL_REPORT_COLUMNS[0].id, "current");
});

test("layout store stays probe-before-CREATE and definition lives in mapping jsonb", function () {
  const store = readFileSync(join(process.cwd(), "app/lib/glStatement/store.ts"), "utf8");
  const schema = readFileSync(join(process.cwd(), "app/lib/glStatement/schema.sql"), "utf8");
  const owner = readFileSync(join(process.cwd(), "app/lib/glStatement/owner-setup.sql"), "utf8");
  assert.match(store, /SELECT 1 FROM public\.gl_statement_layout LIMIT 0/);
  assert.match(store, /CREATE TABLE IF NOT EXISTS public\.gl_statement_layout/);
  assert.match(store, /kind IN \('pl', 'bs', 'cf'\)/);
  assert.match(store, /listStatementLayouts/);
  assert.match(store, /activateStatementLayout/);
  assert.match(schema, /kind IN \('pl', 'bs', 'cf'\)/);
  assert.match(owner, /DROP CONSTRAINT IF EXISTS gl_statement_layout_kind_ck/);
  assert.doesNotMatch(store, /ALTER TABLE nte_/);
  assert.doesNotMatch(owner, /ALTER TABLE nte_/);
});
