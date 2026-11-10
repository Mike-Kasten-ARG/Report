import assert from "node:assert/strict";
import { test } from "node:test";
import {
  formatAsOf,
  formatCard,
  formatCount,
  formatDate,
  formatDateISO,
  formatDateLong,
  formatDateRange,
  formatDays,
  formatLocalDateTime,
  formatMoney,
  formatMoneyCompact,
  formatMoneyExact,
  roundMoney,
  formatMonth,
  formatNumber,
  formatPct,
  formatShortDate,
  formatWithUnit,
  parseDateParts,
  pickAsOfStamp,
  sanitizeCalendarYear,
  scrubJsDateDumps,
} from "./display";

test("currency and check diffs round to cents and never print ($0.00) for a tiny remainder", function () {
  assert.equal(roundMoney(-0), 0);
  assert.equal(roundMoney(-1e-12), 0);
  assert.equal(roundMoney(-0.004), 0);
  assert.equal(Object.is(roundMoney(-0.004), -0), false);
  assert.equal(formatMoneyExact(-0.001, "accounting"), "$0.00");
  assert.equal(formatMoneyExact(-1e-12, "accounting"), "$0.00");
  assert.equal(formatMoneyExact(-0, "accounting"), "$0.00");
  assert.equal(formatMoney(-4.9e-10, { style: "accounting" }), "$0.00");
  assert.equal(formatMoneyExact(0.004, "accounting"), "$0.00");
  assert.equal(formatMoneyExact(-0.006, "accounting"), "($0.01)");
  assert.equal(formatMoneyExact(-36.61, "accounting"), "($36.61)");
  assert.doesNotMatch(formatMoneyExact(-0.001, "accounting"), /\(\$0\.00\)/);
  assert.doesNotMatch(formatMoneyExact(-1e-12), /-\$0\.00/);
});

test("formatWithUnit labels a money figure without rewriting blanks", function () {
  assert.equal(formatWithUnit("$595.35", "M"), "$595.35 / M");
  assert.equal(formatWithUnit("97,250", "EA"), "97,250 / EA");
  assert.equal(formatWithUnit("—", "M"), "—");
  assert.equal(formatWithUnit("$595.35 / M", "M"), "$595.35 / M");
  assert.equal(formatWithUnit("$10.00", ""), "$10.00");
});

test("money never emits $- and supports signed vs accounting", function () {
  assert.equal(formatMoneyExact(-36.61), "-$36.61");
  assert.equal(formatMoneyExact(-36.61, "accounting"), "($36.61)");
  assert.equal(formatMoneyExact(-891.95), "-$891.95");
  assert.equal(formatMoneyExact(-891.95, "accounting"), "($891.95)");
  assert.equal(formatMoneyExact(36.61), "$36.61");
  assert.equal(formatMoney(-36.61), "-$36.61");
  assert.equal(formatMoney(-891.95), "-$891.95");
  assert.equal(String(formatMoney(-891.95)).indexOf("$-"), -1);
  assert.equal(String(formatMoney(-36.61)).indexOf("$-"), -1);
  assert.equal(formatMoney(null), "—");
  assert.equal(formatMoney(undefined, { empty: "$0.00" }), "$0.00");
});

test("compact money uses consistent K/M precision", function () {
  assert.equal(formatMoneyCompact(48000), "$48K");
  assert.equal(formatMoneyCompact(25000), "$25K");
  assert.equal(formatMoneyCompact(1250000), "$1.25M");
  assert.equal(formatMoneyCompact(97271139.23), "$97.27M");
  assert.equal(formatMoneyCompact(-48000), "-$48K");
  assert.equal(formatMoneyCompact(-891.95), "-$892");
  assert.equal(formatMoneyCompact(500), "$500");
  assert.equal(formatMoneyCompact(1456.87), "$1,457");
  assert.equal(String(formatMoneyCompact(-12.5)).indexOf("$-"), -1);
  assert.equal(formatMoneyExact(-891.95), "-$891.95");
  assert.equal(String(formatMoneyExact(-891.95)).indexOf("$-"), -1);
});

test("percent, count, days, and card formats stay precise", function () {
  assert.equal(formatPct(0.183), "18.3%");
  assert.equal(formatPct(18.3, { alreadyPercent: true, digits: 1 }), "18.3%");
  assert.equal(formatNumber(1234), "1,234");
  assert.equal(formatNumber(-40, { digits: 2 }), "-40.00");
  assert.equal(formatCount(5170), "5,170");
  assert.equal(formatCount(5170).indexOf("K"), -1);
  assert.equal(formatDays(1), "1 day");
  assert.equal(formatDays(15), "15 days");
  assert.equal(formatCard("accounting", -36.61), "($36.61)");
  assert.equal(formatCard("pct", 0.2), "20.0%");
});

test("counts stay full integers; compact K/M is for currency only", function () {
  assert.equal(formatCount(5170), "5,170");
  assert.equal(formatCount(1400), "1,400");
  assert.equal(formatCount(2100), "2,100");
  assert.equal(formatCount(5.17e3), "5,170");
  assert.equal(String(formatCount(1400)).indexOf("K"), -1);
  assert.equal(formatNumber(85000), "85,000");
  assert.equal(formatNumber(170000), "170,000");
  assert.equal(String(formatCount(5170)).indexOf("K"), -1);
  assert.equal(formatMoneyCompact(5170), "$5,170");
  assert.equal(formatMoneyCompact(1456.87), "$1,457");
  assert.equal(formatMoneyCompact(25000), "$25K");
  assert.equal(String(formatMoneyCompact(25000)).indexOf(".00K"), -1);
  assert.equal(formatMoneyCompact(1250000), "$1.25M");
});

test("formatLocalDateTime shows readable local time, not a raw ISO/GMT string", function () {
  const stamp = "2026-10-17T23:45:00.000Z";
  const label = formatLocalDateTime(stamp, "—", "America/New_York");
  assert.equal(label, "Oct 17, 2026, 7:45 PM");
  assert.equal(label.indexOf("GMT"), -1);
  assert.equal(label.indexOf("T23:45"), -1);
  assert.equal(label.indexOf("2026-10-17T"), -1);
  const dumped = "Sat Oct 17 2026 23:45:00 GMT+0000 (Coordinated Universal Time)";
  const fromDump = formatLocalDateTime(dumped, "—", "America/New_York");
  assert.equal(fromDump, "Oct 17, 2026, 7:45 PM");
  assert.equal(fromDump.indexOf("GMT"), -1);
  assert.equal(formatLocalDateTime("2026-10-17"), "Oct 17, 2026");
});

test("months render as Jan 2024 never 24-01", function () {
  assert.equal(formatMonth("2024-01"), "Jan 2024");
  assert.equal(formatMonth("2024-01-15"), "Jan 2024");
  assert.equal(formatMonth({ year: 2024, month: 1 }), "Jan 2024");
  assert.equal(formatMonth("24-01"), "24-01");
  assert.equal(String(formatMonth("2025-03")).indexOf("25-03"), -1);
});

test("dates never leak raw JS Date dumps", function () {
  assert.equal(formatDate("2025-03-04"), "Mar 4, 2025");
  assert.equal(formatDate(new Date("2025-03-04T00:00:00.000Z")), "Mar 4, 2025");
  assert.equal(formatDate({ value: "2025-03-04" }), "Mar 4, 2025");
  assert.equal(formatDate({ value: new Date("2025-03-04T00:00:00.000Z") }), "Mar 4, 2025");
  assert.equal(formatDate({ value: "2025-03-04T00:00:00.000Z" }), "Mar 4, 2025");
  assert.equal(String(formatDate({ value: "2025-03-04" })).indexOf("[object Object]"), -1);
  assert.equal(formatDateLong("2025-03-04"), "March 4, 2025");
  assert.equal(formatDateISO("2025-03-04T00:00:00.000Z"), "2025-03-04");
  assert.equal(formatAsOf("2025-03-04"), "As of Mar 4, 2025");
  assert.equal(formatDateRange("2025-03-01", "2025-03-04"), "Mar 1, 2025 → Mar 4, 2025");
  const dumped = "Tue Mar 04 2025 00:00:00 GMT+0000 (Coordinated Universal Time)";
  assert.equal(formatDate(dumped), "Mar 4, 2025");
  assert.equal(formatDate(dumped).indexOf("GMT"), -1);
  assert.equal(formatShortDate("2026-08-24"), "Aug 24");
  assert.equal(formatShortDate("2026-08-24T00:00:00.000Z"), "Aug 24");
  assert.equal(formatShortDate("Mon Aug 24 2026 00:00:00 GMT+0000 (Coordinated Universal Time)"), "Aug 24");
  assert.equal(formatShortDate("Mon Aug 24 2026 00:00:00 GMT+0000 (Coordinated Universal Time)").indexOf("GMT"), -1);
  assert.ok(parseDateParts(dumped));
  assert.equal(
    scrubJsDateDumps("Due " + dumped + " before it slips."),
    "Due Mar 4, 2025 before it slips."
  );
});

test("year bugs 2206 / 206 / 06 parse to 2006, never a 22xx book date", function () {
  assert.equal(sanitizeCalendarYear(2206), 2006);
  assert.equal(sanitizeCalendarYear(206), 2006);
  assert.equal(sanitizeCalendarYear(6), 2006);
  assert.equal(formatDate("2206-07-21"), "Jul 21, 2006");
  assert.equal(formatDate("07/21/06"), "Jul 21, 2006");
  assert.equal(formatDate("07/21/206"), "Jul 21, 2006");
  assert.equal(formatDateISO("2206-07-21"), "2006-07-21");
  assert.equal(formatAsOf("2206-07-21"), "As of Jul 21, 2006");
});

test("Inform YYYYMMDD and full ISO timestamps format as calendar dates", function () {
  assert.equal(formatDate("2026-10-16T00:00:00.000Z"), "Oct 16, 2026");
  assert.equal(formatDate("20261016"), "Oct 16, 2026");
  assert.equal(formatDate(20261016), "Oct 16, 2026");
});

test("as-of stamps cap at the NY review date and pick the latest real book date", function () {
  const now = new Date("2026-09-19T16:00:00.000Z");
  assert.equal(pickAsOfStamp(["2026-09-22", "2026-09-18"], now), "2026-09-19");
  assert.equal(pickAsOfStamp(["2026-09-15", "2026-09-18"], now), "2026-09-18");
  assert.equal(pickAsOfStamp(["2206-07-21", "2026-09-18"], now), "2026-09-18");
  assert.equal(pickAsOfStamp(["2206-07-21"], now), "2006-07-21");
});
