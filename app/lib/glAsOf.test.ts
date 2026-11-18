import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { GlPeriod } from "./glLib";
import {
  actualCalendarKeysFromPeriods,
  budgetFutureNote,
  currentCalendarMonthKey,
  glMonthKind,
  includeInActualYearTotals,
  latestActualsFiscalPeriod,
  latestActualsMonthKey,
  periodIsActual,
  resolveGlAsOfMonthKey,
  splitGlMonthKeys,
} from "./glAsOf";
import { emptyReportingPeriodQuery, catalogReportingPeriods, resolveReportingPeriod } from "./financial-reporting";
import { latestActivePeriod, resolveStatementAsOf } from "./glStatement";
import { buildCashFlowStatement } from "./glCashFlow";
import { buildGlOverviewModel, buildGlRatiosModel } from "./glOverview";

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

function booksThroughSepWithFutureBudget() {
  const rows: GlPeriod[] = [];
  for (let m = 1; m <= 12; m++) {
    const key = "2026-" + (m < 10 ? "0" + m : String(m));
    const end = key + "-28";
    const isActual = m <= 9;
    const isBudgetFuture = m >= 11;
    rows.push(
      period({
        glNum: "4000",
        groupCode: "PSI",
        statement: "IS",
        period: m,
        fiscalYear: "26",
        endDate: end,
        amount: isActual ? 100 + m : isBudgetFuture ? 999 : 0,
        endBal: isActual ? m * 100 : isBudgetFuture ? 9000 : 900,
      })
    );
    rows.push(
      period({
        glNum: "1000",
        groupCode: "B CASH",
        statement: "BS",
        period: m,
        fiscalYear: "26",
        endDate: end,
        amount: 0,
        endBal: 50 + m,
      })
    );
  }
  rows.push(
    period({
      glNum: "4000",
      groupCode: "PSI",
      statement: "IS",
      period: 9,
      fiscalYear: "25",
      endDate: "2025-09-30",
      amount: 80,
      endBal: 800,
    })
  );
  return rows;
}

const OCT_17 = new Date("2026-10-17T16:00:00Z");

test("as-of is the latest actuals period when budget or future rows exist past it", function () {
  const rows = booksThroughSepWithFutureBudget();
  assert.equal(periodIsActual(rows[0]), true);
  assert.equal(latestActualsMonthKey(rows, OCT_17), "2026-09");
  assert.deepEqual(actualCalendarKeysFromPeriods(rows).slice(-3), ["2026-09", "2026-11", "2026-12"]);
  assert.equal(glMonthKind("2026-09", "2026-09"), "actual");
  assert.equal(glMonthKind("2026-10", "2026-09", "2026-10"), "future");
  assert.equal(glMonthKind("2026-12", "2026-09"), "future");
});

test("as-of is capped at the current calendar period even if later actuals exist", function () {
  const rows = [
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 9, endDate: "2026-09-30", amount: 40 }),
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 10, endDate: "2026-10-31", amount: 45 }),
    period({ glNum: "4000", groupCode: "PSI", statement: "IS", period: 12, endDate: "2026-12-31", amount: 200 }),
  ];
  assert.equal(currentCalendarMonthKey(OCT_17), "2026-10");
  assert.equal(latestActualsMonthKey(rows, OCT_17), "2026-10");
  assert.equal(latestActualsFiscalPeriod(rows, 2026, OCT_17), 10);
  assert.equal(latestActivePeriod(rows, 2026, OCT_17), 10);
});

test("statement as-of without an explicit month uses actuals, not MAX(period)", function () {
  const rows = booksThroughSepWithFutureBudget();
  const asOf = resolveStatementAsOf(rows, 2026, null, OCT_17);
  assert.equal(asOf.period, 9);
  assert.equal(asOf.year, 2026);
  const catalog = catalogReportingPeriods(rows);
  const resolved = resolveReportingPeriod(catalog, emptyReportingPeriodQuery(), {
    now: OCT_17,
    periods: rows,
  });
  assert.ok(resolved);
  assert.equal(resolved && resolved.calendarKey, "2026-09");
  assert.equal(resolved && resolved.fiscalPeriod, 9);
});

test("GL Overview actual totals exclude future periods and label them separately", function () {
  const rows = booksThroughSepWithFutureBudget();
  const model = buildGlOverviewModel(
    { periods: rows, pair: { latest: 2026, prior: 2025 } },
    { year: 2026, month: null, report: "all", groups: [], item: null },
    OCT_17
  );
  assert.equal(model.kpis.asOf, "2026-09");
  assert.equal(model.kpis.asOfKind, "actual");
  assert.equal(model.kpis.netSales, 945);
  const future = model.futureSeries.map(function (row) {
    return row.key;
  });
  assert.deepEqual(future, ["2026-10", "2026-11", "2026-12"]);
  assert.equal(model.futureSeries[0].kindLabel, "Budget / Future");
  assert.equal(
    model.futureNote,
    "Oct 2026, Nov 2026, Dec 2026 labeled Budget / Future — not in actual KPIs, YTD, or variance."
  );
  assert.equal(
    model.series.some(function (row) {
      return row.kind === "future" && row.key === "2026-12";
    }),
    true
  );
  assert.equal(
    model.actualSeries.some(function (row) {
      return row.key === "2026-12";
    }),
    false
  );
  const acPsi = model.compare.filter(function (row) {
    return row.group === "PSI";
  })[0];
  assert.ok(acPsi);
  assert.equal(acPsi.ac, 945);
});

test("GL Ratios as-of and trend stay on actuals", function () {
  const rows = booksThroughSepWithFutureBudget();
  const model = buildGlRatiosModel({ periods: rows, pair: { latest: 2026, prior: 2025 } }, null, OCT_17);
  assert.equal(model.asOf, "2026-09");
  assert.equal(
    model.trend.some(function (row) {
      return row.key === "2026-12";
    }),
    false
  );
  assert.deepEqual(
    model.futureTrend.map(function (row) {
      return row.key;
    }),
    ["2026-10", "2026-11", "2026-12"]
  );
  assert.equal(model.futureTrend[0].kindLabel, "Budget / Future");
  assert.equal(
    model.futureNote,
    "Oct 2026, Nov 2026, Dec 2026 labeled Budget / Future — not in actual KPIs, YTD, or variance."
  );
});

test("YTD vs prior year does not mix future months into actuals", function () {
  assert.equal(includeInActualYearTotals("2026-09", "2026-09"), true);
  assert.equal(includeInActualYearTotals("2026-10", "2026-09"), false);
  assert.equal(includeInActualYearTotals("2026-12", "2026-09"), false);
  assert.equal(includeInActualYearTotals("2025-09", "2026-09"), true);
  assert.equal(includeInActualYearTotals("2025-11", "2026-09"), false);
});

test("GL overview and ratios stay on the scoped tenant path and never ALTER NTE_*", function () {
  const overview = readFileSync("app/api/gl/overview/route.ts", "utf8");
  const ratios = readFileSync("app/api/gl/ratios/route.ts", "utf8");
  const cashFlow = readFileSync("app/api/gl/cash-flow/route.ts", "utf8");
  const helper = readFileSync("app/lib/glAsOf.ts", "utf8");
  const model = readFileSync("app/lib/glOverview.ts", "utf8");
  assert.match(overview, /requireGlRead/);
  assert.match(ratios, /requireGlRead/);
  assert.match(cashFlow, /requireGlRead/);
  assert.match(overview + ratios + cashFlow, /alignmentBanner/);
  assert.doesNotMatch(overview + ratios + cashFlow + helper + model, /ALTER\s+TABLE/i);
  assert.doesNotMatch(overview + ratios + cashFlow + helper + model, /ADD\s+COLUMN/i);
});

test("splitGlMonthKeys separates actual trend from future", function () {
  const split = splitGlMonthKeys(["2026-08", "2026-12", "2026-09", "2026-10", "2026-11"], "2026-09", "2026-10");
  assert.deepEqual(split.actual, ["2026-08", "2026-09"]);
  assert.deepEqual(split.future, ["2026-10", "2026-11", "2026-12"]);
});

test("as-of 2026-09 with today 2026-10 treats Oct–Dec as Budget / Future and keeps them out of actuals and YTD", function () {
  const rows = booksThroughSepWithFutureBudget();
  assert.equal(currentCalendarMonthKey(OCT_17), "2026-10");
  assert.equal(latestActualsMonthKey(rows, OCT_17), "2026-09");
  assert.equal(glMonthKind("2026-09", "2026-09", "2026-10"), "actual");
  assert.equal(glMonthKind("2026-10", "2026-09", "2026-10"), "future");
  assert.equal(includeInActualYearTotals("2026-10", "2026-09"), false);

  const split = splitGlMonthKeys(["2026-08", "2026-09", "2026-11", "2026-12"], "2026-09", "2026-10");
  assert.deepEqual(split.actual, ["2026-08", "2026-09"]);
  assert.deepEqual(split.future, ["2026-10", "2026-11", "2026-12"]);
  assert.equal(
    budgetFutureNote(split.future),
    "Oct 2026, Nov 2026, Dec 2026 labeled Budget / Future — not in actual KPIs, YTD, or variance."
  );

  const overview = buildGlOverviewModel(
    { periods: rows, pair: { latest: 2026, prior: 2025 } },
    { year: 2026, month: null, report: "all", groups: [], item: null },
    OCT_17
  );
  assert.deepEqual(
    overview.futureSeries.map(function (row) {
      return row.month;
    }),
    ["Oct 2026", "Nov 2026", "Dec 2026"]
  );
  assert.equal(
    overview.actualSeries.some(function (row) {
      return row.key === "2026-10" || row.key === "2026-11" || row.key === "2026-12";
    }),
    false
  );
  assert.equal(overview.kpis.netSales, 945);
  const acPsi = overview.compare.filter(function (row) {
    return row.group === "PSI";
  })[0];
  assert.ok(acPsi);
  assert.equal(acPsi.ac, 945);

  const ratios = buildGlRatiosModel({ periods: rows, pair: { latest: 2026, prior: 2025 } }, null, OCT_17);
  assert.deepEqual(
    ratios.futureTrend.map(function (row) {
      return row.key;
    }),
    ["2026-10", "2026-11", "2026-12"]
  );
  assert.equal(
    ratios.trend.some(function (row) {
      return row.key === "2026-10";
    }),
    false
  );

  const cash = buildCashFlowStatement(rows, 2026, null, { now: OCT_17 });
  assert.ok(cash);
  assert.equal(cash.asOf, "2026-09");
  assert.equal(cash.asOfLabel, "Sep 2026 (to date)");
  assert.match(cash.comparisons.legend, /YTD through Sep 2026 \(to date\)/);
  assert.equal(
    (cash.monthly || []).some(function (row: { key: string }) {
      return row.key > "2026-09";
    }),
    false
  );

  const asOfEqualsCurrent = splitGlMonthKeys(
    ["2026-08", "2026-09", "2026-10", "2026-11", "2026-12"],
    "2026-10",
    "2026-10"
  );
  assert.deepEqual(asOfEqualsCurrent.actual, ["2026-08", "2026-09", "2026-10"]);
  assert.deepEqual(asOfEqualsCurrent.future, ["2026-11", "2026-12"]);
  assert.equal(glMonthKind("2026-10", "2026-10", "2026-10"), "actual");
});

test("overview and ratios honor the selected period instead of always using latest actuals", function () {
  const rows = [
    period({
      glNum: "4000",
      groupCode: "PSI",
      statement: "IS",
      period: 9,
      endDate: "2026-09-30",
      amount: 100,
      endBal: 900,
    }),
    period({
      glNum: "4000",
      groupCode: "PSI",
      statement: "IS",
      period: 10,
      endDate: "2026-10-31",
      amount: 40,
      endBal: 940,
    }),
  ];
  const nov = new Date("2026-11-17T16:00:00Z");
  assert.equal(resolveGlAsOfMonthKey(rows, 2026, 9, nov), "2026-09");
  assert.equal(resolveGlAsOfMonthKey(rows, 2026, 10, nov), "2026-10");
  assert.equal(resolveGlAsOfMonthKey(rows, null, null, nov), "2026-10");
  const overview = buildGlOverviewModel(
    { periods: rows, pair: { latest: 2026, prior: 2025 } },
    { year: 2026, month: 9, report: "all", groups: [], item: null },
    nov
  );
  assert.equal(overview.kpis.asOf, "2026-09");
  assert.equal(overview.kpis.netSales, 100);
  const ratios = buildGlRatiosModel(
    { periods: rows, pair: { latest: 2026, prior: 2025 } },
    { year: 2026, month: 9 },
    nov
  );
  assert.equal(ratios.asOf, "2026-09");
});

