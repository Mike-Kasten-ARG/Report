import assert from "node:assert/strict";
import { test } from "node:test";
import {
  briefPctChange,
  briefSalesScanStart,
  briefTrendPctPoints,
  capIsoToNyToday,
  defaultAskYear,
  executiveWindows,
  explicitDateRange,
  inclusiveIsoDays,
  invoiceKpiCompare,
  invoiceKpiCompareWithCoverage,
  invoiceKpiPriorCoverage,
  invoiceKpiTrend,
  INVOICE_KPI_NO_PRIOR_LABEL,
  nyCalendarIso,
  NY_TODAY_SQL,
  nyTodaySql,
  withCurrentYearFilter,
  parseExplicitIsoDay,
  priorEquivalentPeriod,
  shiftIsoOneYear,
  sundayOnOrBefore,
  weekSalesWindows,
  yoyYearWindow,
  ytdLytdWindow,
} from "./years";

test("sundayOnOrBefore uses calendar ISO dates, not the host timezone", function () {
  assert.equal(sundayOnOrBefore("2026-09-13"), "2026-09-13");
  assert.equal(sundayOnOrBefore("2026-09-16"), "2026-09-13");
  assert.equal(sundayOnOrBefore("2026-09-12"), "2026-09-06");
  assert.equal(sundayOnOrBefore("2026-01-01"), "2025-12-28");
});

test("NY_TODAY_SQL is America/New_York today, not CURRENT_DATE", function () {
  assert.equal(NY_TODAY_SQL, "(now() AT TIME ZONE 'America/New_York')::date");
  assert.equal(nyTodaySql(), NY_TODAY_SQL);
  assert.equal(
    nyTodaySql("'2026-11-11 00:30:00+00'::timestamptz"),
    "('2026-11-11 00:30:00+00'::timestamptz AT TIME ZONE 'America/New_York')::date"
  );
});

test("weekSalesWindows is Sunday–Saturday and caps this week at as-of", function () {
  assert.deepEqual(weekSalesWindows("2026-09-16"), {
    thisWeekStart: "2026-09-13",
    thisWeekEnd: "2026-09-16",
    lastWeekToDateStart: "2026-09-06",
    lastWeekToDateEnd: "2026-09-09",
    lastWeekStart: "2026-09-06",
    lastWeekEnd: "2026-09-12",
  });
  assert.deepEqual(weekSalesWindows("2026-09-13"), {
    thisWeekStart: "2026-09-13",
    thisWeekEnd: "2026-09-13",
    lastWeekToDateStart: "2026-09-06",
    lastWeekToDateEnd: "2026-09-06",
    lastWeekStart: "2026-09-06",
    lastWeekEnd: "2026-09-12",
  });
  assert.deepEqual(weekSalesWindows("2026-09-12"), {
    thisWeekStart: "2026-09-06",
    thisWeekEnd: "2026-09-12",
    lastWeekToDateStart: "2026-08-30",
    lastWeekToDateEnd: "2026-09-05",
    lastWeekStart: "2026-08-30",
    lastWeekEnd: "2026-09-05",
  });
});

test("week windows straddle year-end on early January as-of dates", function () {
  assert.deepEqual(weekSalesWindows("2026-01-01"), {
    thisWeekStart: "2025-12-28",
    thisWeekEnd: "2026-01-01",
    lastWeekToDateStart: "2025-12-21",
    lastWeekToDateEnd: "2025-12-25",
    lastWeekStart: "2025-12-21",
    lastWeekEnd: "2025-12-27",
  });
  assert.equal(
    briefSalesScanStart({ ytdStart: "2026-01-01", lastWeekStart: "2025-12-21" }),
    "2025-12-21"
  );
  assert.equal(
    briefSalesScanStart({ ytdStart: "2026-01-01", lastWeekStart: "2026-01-04" }),
    "2026-01-01"
  );
});

test("NY New Year's Eve: defaultAskYear and exec windows stay on 2026 until midnight ET", function () {
  const nyeEt = new Date("2027-01-01T04:30:00Z");
  assert.equal(defaultAskYear("", nyeEt), "2026");
  const nyeWin = executiveWindows(null, null, nyeEt);
  assert.equal(nyeWin.asOf, "2026-12-31");
  assert.equal(nyeWin.mtdStart, "2026-12-01");
  assert.equal(nyeWin.mtdEnd, "2026-12-31");
  assert.equal(nyeWin.ytdStart, "2026-01-01");
  assert.equal(nyeWin.ytdEnd, "2026-12-31");

  const newYearEt = new Date("2027-01-01T05:30:00Z");
  assert.equal(defaultAskYear("", newYearEt), "2027");
  const nyWin = executiveWindows(null, null, newYearEt);
  assert.equal(nyWin.asOf, "2027-01-01");
  assert.equal(nyWin.mtdStart, "2027-01-01");
  assert.equal(nyWin.ytdStart, "2027-01-01");
});

test("executiveWindows live as-of uses America/New_York, not UTC", function () {
  const stillTueNy = executiveWindows(null, null, new Date("2026-09-16T03:30:00Z"));
  assert.equal(stillTueNy.asOf, "2026-09-15");
  assert.equal(stillTueNy.thisWeekStart, "2026-09-13");
  assert.equal(stillTueNy.thisWeekEnd, "2026-09-15");
  assert.equal(stillTueNy.lastWeekToDateStart, "2026-09-06");
  assert.equal(stillTueNy.lastWeekToDateEnd, "2026-09-08");
  assert.equal(stillTueNy.lastWeekStart, "2026-09-06");
  assert.equal(stillTueNy.lastWeekEnd, "2026-09-12");

  const wedNy = executiveWindows(null, null, new Date("2026-09-16T16:00:00Z"));
  assert.equal(wedNy.asOf, "2026-09-16");
  assert.equal(wedNy.thisWeekStart, "2026-09-13");
  assert.equal(wedNy.thisWeekEnd, "2026-09-16");
  assert.equal(wedNy.lastWeekToDateStart, "2026-09-06");
  assert.equal(wedNy.lastWeekToDateEnd, "2026-09-09");
  assert.equal(wedNy.lastWeekStart, "2026-09-06");
  assert.equal(wedNy.lastWeekEnd, "2026-09-12");
});

test("executiveWindows YTD is Jan 1 through the named month, not the month window", function () {
  const past = executiveWindows(2026, 9, new Date("2026-10-19T16:00:00.000Z"));
  assert.equal(past.mtdStart, "2026-09-01");
  assert.equal(past.mtdEnd, "2026-09-30");
  assert.equal(past.ytdStart, "2026-01-01");
  assert.equal(past.ytdEnd, "2026-09-30");
  assert.notEqual(past.ytdStart, past.mtdStart);

  const current = executiveWindows(2026, 10, new Date("2026-10-19T16:00:00.000Z"));
  assert.equal(current.mtdStart, "2026-10-01");
  assert.equal(current.mtdEnd, "2026-10-19");
  assert.equal(current.ytdStart, "2026-01-01");
  assert.equal(current.ytdEnd, "2026-10-19");
});

test("ytdLytdWindow is calendar YTD vs the same day-of-year last year", function () {
  const live = ytdLytdWindow(null, null, new Date("2026-10-18T16:00:00.000Z"));
  assert.equal(live.ytdStart, "2026-01-01");
  assert.equal(live.ytdEnd, "2026-10-18");
  assert.equal(live.lytdStart, "2025-01-01");
  assert.equal(live.lytdEnd, "2025-10-18");
  assert.equal(live.vsLabel, "LYTD");

  const mtd = ytdLytdWindow(2026, 10, new Date("2026-10-18T16:00:00.000Z"));
  assert.equal(mtd.ytdStart, "2026-10-01");
  assert.equal(mtd.ytdEnd, "2026-10-18");
  assert.equal(mtd.lytdStart, "2025-10-01");
  assert.equal(mtd.lytdEnd, "2025-10-18");
  assert.equal(mtd.vsLabel, "LMTD");
});

test("explicit from/to ISO days override the sidebar window", function () {
  const now = new Date("2026-10-18T16:00:00.000Z");
  assert.equal(parseExplicitIsoDay("/mikes-360/customer"), null);
  assert.deepEqual(explicitDateRange("2026-01-01", "2026-10-18", now), {
    startDate: "2026-01-01",
    endDate: "2026-10-18",
  });
  assert.deepEqual(explicitDateRange("2026-12-31", "2026-01-01", now), {
    startDate: "2026-01-01",
    endDate: "2026-10-18",
  });
  assert.equal(explicitDateRange("2026-01-01", null, now), null);
});

test("default YoY / drill-down window ends on the NY current date, not Dec 31", function () {
  const now = new Date("2026-09-19T16:00:00.000Z");
  const yoy = yoyYearWindow(now);
  assert.equal(yoy.currentYear, 2026);
  assert.equal(yoy.startDate, "2024-01-01");
  assert.equal(yoy.endDate, "2026-09-19");
  assert.notEqual(yoy.endDate, "2026-12-31");
  assert.equal(nyCalendarIso(now), "2026-09-19");
  assert.equal(capIsoToNyToday("2026-12-31", now), "2026-09-19");
  assert.equal(capIsoToNyToday("2026-09-22", now), "2026-09-19");
  assert.equal(capIsoToNyToday("2025-12-31", now), "2025-12-31");
});

function assertPriorPeriod(start: string, end: string, priorStart: string, priorEnd: string) {
  const days = inclusiveIsoDays(start, end);
  const prior = priorEquivalentPeriod(start, end);
  assert.deepEqual(prior, { start: priorStart, end: priorEnd });
  assert.equal(inclusiveIsoDays(prior.start, prior.end), days);
  assert.ok(prior.end < start, "prior period must not overlap the displayed range");
  const compare = invoiceKpiCompare(start, end);
  assert.equal(compare.vsLabel, "prior period");
  assert.equal(compare.priorStart, priorStart);
  assert.equal(compare.priorEnd, priorEnd);
  assert.equal(compare.tooltip, "Compared " + priorStart + " to " + priorEnd);
}

test("shiftIsoOneYear clamps Feb 29 and is not the Invoice KPI prior-period helper", function () {
  assert.equal(shiftIsoOneYear("2024-02-29"), "2023-02-28");
  assert.equal(shiftIsoOneYear("2026-10-17"), "2025-10-17");
  const multi = priorEquivalentPeriod("2024-01-01", "2026-10-17");
  assert.notDeepEqual(multi, { start: shiftIsoOneYear("2024-01-01"), end: shiftIsoOneYear("2026-10-17") });
});

test("prior period is an adjacent equal-length span (exact day-count)", function () {
  // Default multi-year sidebar window from #345: 1,021 inclusive days.
  // Calendar-aligned shift-by-length (2021-01-01..2023-10-17) is 1,020 days — rejected.
  assert.equal(inclusiveIsoDays("2024-01-01", "2026-10-17"), 1021);
  assert.equal(inclusiveIsoDays("2021-01-01", "2023-10-17"), 1020);
  assertPriorPeriod("2024-01-01", "2026-10-17", "2021-03-16", "2023-12-31");

  const compare = invoiceKpiCompare("2024-01-01", "2026-10-17");
  assert.notEqual(compare.priorStart, "2023-01-01");
  assert.notEqual(compare.priorEnd, "2025-10-17");
  assert.notEqual(compare.priorStart, "2025-01-01");
  assert.notEqual(compare.vsLabel, "LYTD");
});

test("default YoY sidebar window compares to the adjacent equal-length prior period", function () {
  const asOf = new Date("2026-10-17T16:00:00.000Z");
  const yoy = yoyYearWindow(asOf);
  assert.equal(yoy.startDate, "2024-01-01");
  assert.equal(yoy.endDate, "2026-10-17");
  assertPriorPeriod(yoy.startDate, yoy.endDate, "2021-03-16", "2023-12-31");
});

test("prior period covers a 1-year range, a 3-year range, a 1-month range, and a single day", function () {
  assertPriorPeriod("2026-01-01", "2026-10-17", "2025-03-17", "2025-12-31");
  assertPriorPeriod("2025-01-01", "2025-12-31", "2024-01-02", "2024-12-31");
  assertPriorPeriod("2023-01-01", "2025-12-31", "2020-01-01", "2022-12-31");
  assertPriorPeriod("2026-10-01", "2026-10-17", "2026-09-14", "2026-09-30");
  assertPriorPeriod("2026-09-01", "2026-09-30", "2026-08-02", "2026-08-31");
  assertPriorPeriod("2026-10-17", "2026-10-17", "2026-10-16", "2026-10-16");
});

test("prior period handles leap days and month-end without overlapping", function () {
  assertPriorPeriod("2024-02-29", "2024-02-29", "2024-02-28", "2024-02-28");
  assertPriorPeriod("2024-02-01", "2024-02-29", "2024-01-03", "2024-01-31");
  assertPriorPeriod("2025-02-01", "2025-02-28", "2025-01-04", "2025-01-31");
  assertPriorPeriod("2024-01-01", "2024-12-31", "2022-12-31", "2023-12-31");
  assertPriorPeriod("2024-01-31", "2024-03-31", "2023-12-01", "2024-01-30");
  assertPriorPeriod("2025-01-31", "2025-03-31", "2024-12-02", "2025-01-30");
  assertPriorPeriod("2024-02-29", "2025-02-28", "2023-02-28", "2024-02-28");
});

test("prior period is incomplete when first invoice is after prior start", function () {
  const incomplete = invoiceKpiCompareWithCoverage("2024-01-01", "2026-10-17", "2022-08-15");
  assert.equal(incomplete.priorStart, "2021-03-16");
  assert.equal(incomplete.priorEnd, "2023-12-31");
  assert.equal(incomplete.firstDataDate, "2022-08-15");
  assert.equal(incomplete.priorIncomplete, true);
  assert.equal(incomplete.tooltip, "Compared 2021-03-16 to 2023-12-31 — data starts 2022-08-15");
  const trend = invoiceKpiTrend(1800000, 1000, incomplete);
  assert.equal(trend.text, INVOICE_KPI_NO_PRIOR_LABEL);
  assert.equal(trend.up, undefined);
  assert.equal(trend.title, incomplete.tooltip);
  assert.equal(String(trend.text).indexOf("%"), -1);
});

test("prior period is complete when first invoice is on or before prior start", function () {
  const complete = invoiceKpiCompareWithCoverage("2024-01-01", "2026-10-17", "2020-01-01");
  assert.equal(complete.priorIncomplete, false);
  assert.equal(complete.firstDataDate, "2020-01-01");
  assert.equal(complete.tooltip, "Compared 2021-03-16 to 2023-12-31");
  const trend = invoiceKpiTrend(110, 100, complete);
  assert.equal(trend.text, "+10% vs prior period");
  assert.equal(trend.up, true);
  assert.equal(trend.title, complete.tooltip);
});

test("prior period is complete when prior start equals the first invoice date", function () {
  const boundary = invoiceKpiCompareWithCoverage("2024-01-01", "2026-10-17", "2021-03-16");
  assert.equal(boundary.priorStart, "2021-03-16");
  assert.equal(boundary.firstDataDate, "2021-03-16");
  assert.equal(boundary.priorIncomplete, false);
  assert.equal(boundary.tooltip, "Compared 2021-03-16 to 2023-12-31");
  const coverage = invoiceKpiPriorCoverage("2021-03-16", "2021-03-16");
  assert.equal(coverage.priorIncomplete, false);
});

test("prior period is incomplete when there is no invoice data", function () {
  const none = invoiceKpiCompareWithCoverage("2024-01-01", "2026-10-17", null);
  assert.equal(none.firstDataDate, null);
  assert.equal(none.priorIncomplete, true);
  assert.equal(none.tooltip, "Compared 2021-03-16 to 2023-12-31 — no invoice data");
  const trend = invoiceKpiTrend(0, 0, none);
  assert.equal(trend.text, "No prior-period data");
  assert.equal(trend.up, undefined);
  assert.equal(trend.title, none.tooltip);
});

test("sidebar month as-of still uses Sunday–Saturday weeks through that month", function () {
  const jan = executiveWindows(2026, 1, new Date("2026-09-16T16:00:00Z"));
  assert.equal(jan.asOf, "2026-01-31");
  assert.equal(jan.thisWeekStart, "2026-01-25");
  assert.equal(jan.thisWeekEnd, "2026-01-31");
  assert.equal(jan.lastWeekToDateStart, "2026-01-18");
  assert.equal(jan.lastWeekToDateEnd, "2026-01-24");
  assert.equal(jan.lastWeekStart, "2026-01-18");
  assert.equal(jan.lastWeekEnd, "2026-01-24");
  assert.equal(briefSalesScanStart(jan), jan.ytdStart);
});

test("week-to-date compares matched elapsed days, not the full prior week (#522)", function () {
  // Tuesday 2026-11-10: this week Sun–Tue Nov 8–10 vs prior Sun–Tue Nov 1–3.
  // Last full week Nov 1–7 stays a separate reference.
  const tue = weekSalesWindows("2026-11-10");
  assert.deepEqual(tue, {
    thisWeekStart: "2026-11-08",
    thisWeekEnd: "2026-11-10",
    lastWeekToDateStart: "2026-11-01",
    lastWeekToDateEnd: "2026-11-03",
    lastWeekStart: "2026-11-01",
    lastWeekEnd: "2026-11-07",
  });
  assert.equal(inclusiveIsoDays(tue.thisWeekStart, tue.thisWeekEnd), 3);
  assert.equal(inclusiveIsoDays(tue.lastWeekToDateStart, tue.lastWeekToDateEnd), 3);
  assert.equal(inclusiveIsoDays(tue.lastWeekStart, tue.lastWeekEnd), 7);
  assert.notEqual(tue.lastWeekToDateEnd, tue.lastWeekEnd);

  // Tenant yb books (read-only): $346,992.04 Nov 8–10 vs $585,172.21 full Nov 1–7
  // was shown as -40.7%. Matched Nov 1–3 is $347,205.95 → -0.1%.
  const thisWeek = 346992.04;
  const lastWeekFull = 585172.21;
  const lastWeekToDate = 347205.95;
  assert.equal(briefTrendPctPoints(briefPctChange(thisWeek, lastWeekFull)), -40.7);
  assert.equal(briefTrendPctPoints(briefPctChange(thisWeek, lastWeekToDate)), -0.1);

  const sat = weekSalesWindows("2026-11-07");
  assert.equal(sat.thisWeekStart, "2026-11-01");
  assert.equal(sat.thisWeekEnd, "2026-11-07");
  assert.equal(sat.lastWeekToDateStart, "2026-10-25");
  assert.equal(sat.lastWeekToDateEnd, "2026-10-31");
  assert.equal(sat.lastWeekStart, "2026-10-25");
  assert.equal(sat.lastWeekEnd, "2026-10-31");
  assert.equal(sat.lastWeekToDateEnd, sat.lastWeekEnd);
});

test("withCurrentYearFilter sets the New York calendar year and keeps an existing year", function () {
  const now = new Date("2026-01-01T04:30:00.000Z");
  assert.equal(withCurrentYearFilter("/", now), "/?year=2025");
  assert.equal(withCurrentYearFilter("/invoice-dash/overview", new Date("2026-11-09T16:00:00.000Z")), "/invoice-dash/overview?year=2026");
  assert.equal(withCurrentYearFilter("/?month=3", new Date("2026-11-09T16:00:00.000Z")), "/?month=3&year=2026");
  assert.equal(withCurrentYearFilter("/dashboards/x?year=2024", new Date("2026-11-09T16:00:00.000Z")), "/dashboards/x?year=2024");
});
