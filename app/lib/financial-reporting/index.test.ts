import test from "node:test";
import assert from "node:assert/strict";
import type { GlPeriod } from "../glLib";
import { buildStatement } from "../glStatement";
import {
  CASH_FLOW_REPORT_COLUMNS,
  FINANCIAL_REPORT_COLUMN_IDS,
  FINANCIAL_REPORT_COLUMNS,
  applyReportingPeriodParams,
  calendarMonthOptions,
  catalogReportingPeriods,
  emptyReportingPeriodQuery,
  fiscalPeriodOptions,
  fiscalYearOptions,
  finishReportValues,
  formatReportValue,
  lineToPdfRow,
  packageHeadlines,
  parseFinancialReportScope,
  parseReportingPeriodQuery,
  pdfColumnsFor,
  reportingPeriodKey,
  resolveReportingPeriod,
  statementToPdfRows,
  statementToReport,
} from "./index";
import {
  catalogReportingPeriods as catalogFromBarrelPath,
  parseReportingPeriodQuery as parseFromBarrelPath,
  resolveReportingPeriod as resolveFromBarrelPath,
} from "app/lib/financial-reporting";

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

function julyFiscalRows() {
  return [
    period({
      glNum: "4000",
      groupCode: "PSI",
      statement: "IS",
      fiscalYear: "26",
      period: 1,
      endDate: "2025-07-31",
      amount: 10,
      endBal: 10,
    }),
    period({
      glNum: "4000",
      groupCode: "PSI",
      statement: "IS",
      fiscalYear: "26",
      period: 3,
      endDate: "2025-09-30",
      amount: 30,
      endBal: 60,
    }),
    period({
      glNum: "4000",
      groupCode: "PSI",
      statement: "IS",
      fiscalYear: "25",
      period: 3,
      endDate: "2024-09-30",
      amount: 20,
      endBal: 40,
    }),
  ];
}

test("catalog maps fiscal period and calendar close when the year is offset", function () {
  const catalog = catalogReportingPeriods(julyFiscalRows());
  assert.equal(catalog.length, 3);
  assert.equal(catalog[0].key, "fy2026-p03");
  assert.equal(catalog[0].fiscalYear, 2026);
  assert.equal(catalog[0].fiscalPeriod, 3);
  assert.equal(catalog[0].calendarKey, "2025-09");
  assert.equal(catalog[0].label, "Sep 2025");
  assert.equal(catalog[0].fiscalLabel, "FY 2026 P03");
  assert.equal(reportingPeriodKey(2026, 3), "fy2026-p03");
});

test("resolve prefers sidebar fiscal year/month over a stale calendar key", function () {
  const catalog = catalogReportingPeriods(julyFiscalRows());
  const byFiscal = resolveReportingPeriod(catalog, {
    periodKey: "fy2026-p03",
    calendarKey: "2025-09",
    fiscalYear: 2026,
    fiscalPeriod: 1,
  });
  assert.equal(byFiscal && byFiscal.key, "fy2026-p01");
  assert.equal(byFiscal && byFiscal.calendarKey, "2025-07");

  const byCal = resolveReportingPeriod(catalog, {
    periodKey: "",
    calendarKey: "2025-09",
    fiscalYear: null,
    fiscalPeriod: null,
  });
  assert.equal(byCal && byCal.key, "fy2026-p03");

  const latest = resolveReportingPeriod(catalog, emptyReportingPeriodQuery());
  assert.equal(latest && latest.key, "fy2026-p03");
});

test("selector option lists stay calendar + fiscal and newest first", function () {
  const catalog = catalogReportingPeriods(julyFiscalRows());
  const months = calendarMonthOptions(catalog);
  assert.equal(months[0].value, "2025-09");
  assert.match(months[0].label, /Sep 2025/);
  assert.match(months[0].label, /FY 2026 P03/);
  const years = fiscalYearOptions(catalog);
  assert.deepEqual(
    years.map(function (row) {
      return row.value;
    }),
    ["2026", "2025"]
  );
  const periods = fiscalPeriodOptions(catalog, 2026);
  assert.equal(periods[0].value, "3");
  assert.equal(periods[periods.length - 1].value, "1");
});

test("URL parse/write keeps sidebar year/month as fiscal and cal as calendar", function () {
  const params = new URLSearchParams("year=2026&month=3&cal=2025-09&periodKey=fy2026-p03");
  const q = parseReportingPeriodQuery(params);
  assert.equal(q.fiscalYear, 2026);
  assert.equal(q.fiscalPeriod, 3);
  assert.equal(q.calendarKey, "2025-09");
  const catalog = catalogReportingPeriods(julyFiscalRows());
  const period = resolveReportingPeriod(catalog, q);
  assert.ok(period);
  const next = new URLSearchParams();
  applyReportingPeriodParams(next, period);
  assert.equal(next.get("year"), "2026");
  assert.equal(next.get("month"), "3");
  assert.equal(next.get("cal"), "2025-09");
  assert.equal(next.get("periodKey"), "fy2026-p03");
});

test("P&L/BS column contract is the shared PDF surface", function () {
  assert.deepEqual(
    FINANCIAL_REPORT_COLUMNS.map(function (col) {
      return col.id;
    }),
    ["current", "ytd", "priorYear", "variance", "variancePct"]
  );
  assert.deepEqual(
    CASH_FLOW_REPORT_COLUMNS.map(function (col) {
      return col.id;
    }),
    ["amount", "priorYear", "variance"]
  );
  const pdf = pdfColumnsFor("pl");
  assert.equal(pdf[0].id, "line");
  assert.equal(pdf[0].pdfAlign, "left");
  assert.equal(pdf.length, 6);
  assert.equal(pdfColumnsFor("cf").length, 4);
  assert.match(formatReportValue("money", -12.5), /\(/);
  assert.equal(formatReportValue("pct", null), "—");
});

test("statementToReport copies current/YTD/prior/variance for other report pages", function () {
  const rows = [
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 12, fiscalYear: "26", amount: 100, endBal: 1200, endDate: "2026-12-31" }),
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 11, fiscalYear: "26", amount: 80, endBal: 1100, endDate: "2026-11-30" }),
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 12, fiscalYear: "25", amount: 90, endBal: 1000, endDate: "2025-12-31" }),
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 11, fiscalYear: "25", amount: 70, endBal: 910, endDate: "2025-11-30" }),
    period({ glNum: "5000", groupCode: "COS", statement: "IS", period: 12, fiscalYear: "26", amount: 40, endBal: 400, endDate: "2026-12-31" }),
    period({ glNum: "5000", groupCode: "COS", statement: "IS", period: 11, fiscalYear: "26", amount: 30, endBal: 360, endDate: "2026-11-30" }),
    period({ glNum: "5000", groupCode: "COS", statement: "IS", period: 12, fiscalYear: "25", amount: 35, endBal: 350, endDate: "2025-12-31" }),
    period({ glNum: "5000", groupCode: "COS", statement: "IS", period: 11, fiscalYear: "25", amount: 25, endBal: 315, endDate: "2025-11-30" }),
  ];
  const catalog = catalogReportingPeriods(rows);
  const asOf = resolveReportingPeriod(catalog, {
    periodKey: "",
    calendarKey: "",
    fiscalYear: 2026,
    fiscalPeriod: 12,
  });
  assert.ok(asOf);
  const built = buildStatement({ kind: "pl", periods: rows, year: 2026, month: 12 });
  const report = statementToReport(built, asOf);
  assert.equal(report.kind, "pl");
  assert.equal(report.columns, FINANCIAL_REPORT_COLUMNS);
  const sales = report.lines.filter(function (line) {
    return line.id === "sales-product";
  })[0];
  assert.equal(sales.values.current, 100);
  assert.equal(sales.values.ytd, 180);
  assert.equal(sales.values.priorYear, 160);
  assert.equal(sales.values.variance, 20);
  const headlines = packageHeadlines({ pl: report, bs: null, cf: null });
  assert.equal(headlines[0].id, "pl-net-income");
  assert.equal(headlines[0].statement, "pl");
  const pdfRow = lineToPdfRow(sales);
  assert.equal(pdfRow.cells[0].key, "line");
  assert.equal(pdfRow.cells[0].text, sales.label);
  assert.equal(pdfRow.cells.length, 6);
  assert.ok(statementToPdfRows(report).length >= 1);
});

test("finishReportValues is the Coder 2 variance helper", function () {
  assert.deepEqual(FINANCIAL_REPORT_COLUMN_IDS, ["current", "ytd", "priorYear", "variance", "variancePct"]);
  const money = finishReportValues(100, 180, 160);
  assert.equal(money.variance, 20);
  assert.equal(money.variancePct, 20 / 160);
  const fromZero = finishReportValues(5, 5, 0);
  assert.equal(fromZero.variance, 5);
  assert.equal(fromZero.variancePct, null);
  const flat = finishReportValues(0, 0, 0);
  assert.equal(flat.variancePct, 0);
});

test("Coder 2 #285 barrel path exports parse/catalog/resolve under exact names", function () {
  assert.equal(parseFromBarrelPath, parseReportingPeriodQuery);
  assert.equal(catalogFromBarrelPath, catalogReportingPeriods);
  assert.equal(resolveFromBarrelPath, resolveReportingPeriod);
});

test("consolidated vs branch scope is a layout contract, not a second GL cut", function () {
  assert.deepEqual(parseFinancialReportScope(new URLSearchParams()), { kind: "consolidated", branch: "" });
  assert.deepEqual(parseFinancialReportScope(new URLSearchParams("branch=all")), { kind: "consolidated", branch: "" });
  assert.deepEqual(parseFinancialReportScope(new URLSearchParams("branch=DAL")), { kind: "branch", branch: "DAL" });
});
