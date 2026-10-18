import assert from "node:assert/strict";
import { test } from "node:test";
import {
  briefSalesScanStart,
  capIsoToNyToday,
  executiveWindows,
  invoiceKpiCompare,
  nyCalendarIso,
  priorEquivalentPeriod,
  shiftIsoOneYear,
  sundayOnOrBefore,
  weekSalesWindows,
  yoyYearWindow,
} from "./years";

test("sundayOnOrBefore uses calendar ISO dates, not the host timezone", function () {
  assert.equal(sundayOnOrBefore("2026-09-13"), "2026-09-13");
  assert.equal(sundayOnOrBefore("2026-09-16"), "2026-09-13");
  assert.equal(sundayOnOrBefore("2026-09-12"), "2026-09-06");
  assert.equal(sundayOnOrBefore("2026-01-01"), "2025-12-28");
});

test("weekSalesWindows is Sunday–Saturday and caps this week at as-of", function () {
  assert.deepEqual(weekSalesWindows("2026-09-16"), {
    thisWeekStart: "2026-09-13",
    thisWeekEnd: "2026-09-16",
    lastWeekStart: "2026-09-06",
    lastWeekEnd: "2026-09-12",
  });
  assert.deepEqual(weekSalesWindows("2026-09-13"), {
    thisWeekStart: "2026-09-13",
    thisWeekEnd: "2026-09-13",
    lastWeekStart: "2026-09-06",
    lastWeekEnd: "2026-09-12",
  });
  assert.deepEqual(weekSalesWindows("2026-09-12"), {
    thisWeekStart: "2026-09-06",
    thisWeekEnd: "2026-09-12",
    lastWeekStart: "2026-08-30",
    lastWeekEnd: "2026-09-05",
  });
});

test("week windows straddle year-end on early January as-of dates", function () {
  assert.deepEqual(weekSalesWindows("2026-01-01"), {
    thisWeekStart: "2025-12-28",
    thisWeekEnd: "2026-01-01",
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

test("executiveWindows live as-of uses America/New_York, not UTC", function () {
  const stillTueNy = executiveWindows(null, null, new Date("2026-09-16T03:30:00Z"));
  assert.equal(stillTueNy.asOf, "2026-09-15");
  assert.equal(stillTueNy.thisWeekStart, "2026-09-13");
  assert.equal(stillTueNy.thisWeekEnd, "2026-09-15");
  assert.equal(stillTueNy.lastWeekStart, "2026-09-06");
  assert.equal(stillTueNy.lastWeekEnd, "2026-09-12");

  const wedNy = executiveWindows(null, null, new Date("2026-09-16T16:00:00Z"));
  assert.equal(wedNy.asOf, "2026-09-16");
  assert.equal(wedNy.thisWeekStart, "2026-09-13");
  assert.equal(wedNy.thisWeekEnd, "2026-09-16");
  assert.equal(wedNy.lastWeekStart, "2026-09-06");
  assert.equal(wedNy.lastWeekEnd, "2026-09-12");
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

test("prior equivalent period is the same span shifted back one year", function () {
  assert.equal(shiftIsoOneYear("2024-02-29"), "2023-02-28");
  assert.equal(shiftIsoOneYear("2026-10-17"), "2025-10-17");
  const multi = priorEquivalentPeriod("2024-01-01", "2026-10-17");
  assert.deepEqual(multi, { start: "2023-01-01", end: "2025-10-17" });
  const ytd = priorEquivalentPeriod("2026-01-01", "2026-10-17");
  assert.deepEqual(ytd, { start: "2025-01-01", end: "2025-10-17" });
  const month = priorEquivalentPeriod("2026-10-01", "2026-10-17");
  assert.deepEqual(month, { start: "2025-10-01", end: "2025-10-17" });

  const compare = invoiceKpiCompare("2024-01-01", "2026-10-17");
  assert.equal(compare.vsLabel, "prior period");
  assert.equal(compare.priorStart, "2023-01-01");
  assert.equal(compare.priorEnd, "2025-10-17");
  assert.equal(compare.tooltip, "Compared 2023-01-01 to 2025-10-17");
  assert.notEqual(compare.priorStart, "2025-01-01");
});

test("sidebar month as-of still uses Sunday–Saturday weeks through that month", function () {
  const jan = executiveWindows(2026, 1, new Date("2026-09-16T16:00:00Z"));
  assert.equal(jan.asOf, "2026-01-31");
  assert.equal(jan.thisWeekStart, "2026-01-25");
  assert.equal(jan.thisWeekEnd, "2026-01-31");
  assert.equal(jan.lastWeekStart, "2026-01-18");
  assert.equal(jan.lastWeekEnd, "2026-01-24");
  assert.equal(briefSalesScanStart(jan), jan.ytdStart);
});
