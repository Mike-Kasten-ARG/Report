import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isAskSalesBookQuestion,
  rangeFromYearMonth,
  resolveAskPeriod,
  wantsHighestSales,
} from "./period";

test("today / MTD / YTD around ET midnight at month and year boundaries", function () {
  const beforeOct = new Date("2026-10-01T03:59:00Z");
  const todaySep = resolveAskPeriod("sales today", {}, beforeOct);
  assert.equal(todaySep.key, "today");
  assert.equal(todaySep.startDate, "2026-09-30");
  assert.equal(todaySep.endDate, "2026-09-30");
  const mtdSep = resolveAskPeriod("sales MTD", {}, beforeOct);
  assert.equal(mtdSep.startDate, "2026-09-01");
  assert.equal(mtdSep.endDate, "2026-09-30");
  const ytdSep = resolveAskPeriod("YTD sales", {}, beforeOct);
  assert.equal(ytdSep.startDate, "2026-01-01");
  assert.equal(ytdSep.endDate, "2026-09-30");

  const oct1 = new Date("2026-10-01T04:00:00Z");
  const todayOct = resolveAskPeriod("sales today", {}, oct1);
  assert.equal(todayOct.startDate, "2026-10-01");
  assert.equal(todayOct.endDate, "2026-10-01");
  const mtdOct = resolveAskPeriod("month to date sales", {}, oct1);
  assert.equal(mtdOct.startDate, "2026-10-01");
  assert.equal(mtdOct.endDate, "2026-10-01");
  const ytdOct = resolveAskPeriod("year to date sales", {}, oct1);
  assert.equal(ytdOct.startDate, "2026-01-01");
  assert.equal(ytdOct.endDate, "2026-10-01");

  const nye = new Date("2027-01-01T04:30:00Z");
  const todayNye = resolveAskPeriod("sales today", {}, nye);
  assert.equal(todayNye.startDate, "2026-12-31");
  const mtdNye = resolveAskPeriod("sales MTD", {}, nye);
  assert.equal(mtdNye.startDate, "2026-12-01");
  assert.equal(mtdNye.endDate, "2026-12-31");
  const ytdNye = resolveAskPeriod("sales YTD", {}, nye);
  assert.equal(ytdNye.startDate, "2026-01-01");
  assert.equal(ytdNye.endDate, "2026-12-31");

  const newYear = new Date("2027-01-01T05:30:00Z");
  const todayNy = resolveAskPeriod("sales today", {}, newYear);
  assert.equal(todayNy.startDate, "2027-01-01");
  const mtdNy = resolveAskPeriod("sales MTD", {}, newYear);
  assert.equal(mtdNy.startDate, "2027-01-01");
  assert.equal(mtdNy.endDate, "2027-01-01");
  const ytdNy = resolveAskPeriod("sales YTD", {}, newYear);
  assert.equal(ytdNy.startDate, "2027-01-01");
  assert.equal(ytdNy.endDate, "2027-01-01");
});

test("yesterday, QTD, last month, and explicit dates are deterministic in America/New_York", function () {
  const now = new Date("2026-10-20T16:00:00Z");
  const yesterday = resolveAskPeriod("sales yesterday", {}, now);
  assert.equal(yesterday.key, "yesterday");
  assert.equal(yesterday.startDate, "2026-10-19");
  assert.equal(yesterday.endDate, "2026-10-19");

  const qtd = resolveAskPeriod("QTD sales", {}, now);
  assert.equal(qtd.key, "qtd");
  assert.equal(qtd.startDate, "2026-10-01");
  assert.equal(qtd.endDate, "2026-10-20");

  const jan = resolveAskPeriod("sales this quarter", {}, new Date("2026-02-03T17:00:00Z"));
  assert.equal(jan.startDate, "2026-01-01");
  assert.equal(jan.endDate, "2026-02-03");

  const last = resolveAskPeriod("sales last month", {}, now);
  assert.equal(last.key, "last_month");
  assert.equal(last.startDate, "2026-09-01");
  assert.equal(last.endDate, "2026-09-30");

  const janLast = resolveAskPeriod("sales last month", {}, new Date("2026-01-05T17:00:00Z"));
  assert.equal(janLast.startDate, "2025-12-01");
  assert.equal(janLast.endDate, "2025-12-31");

  const custom = resolveAskPeriod("sales from 2026-10-01 to 2026-10-15", {}, now);
  assert.equal(custom.key, "custom");
  assert.equal(custom.startDate, "2026-10-01");
  assert.equal(custom.endDate, "2026-10-15");
});

test("sales today does not use sidebar YTD year=2026 month=all", function () {
  const now = new Date("2026-10-20T16:00:00Z");
  const period = resolveAskPeriod("sales today", { year: "2026", month: "all" }, now);
  assert.equal(period.key, "today");
  assert.equal(period.startDate, "2026-10-20");
  assert.equal(period.endDate, "2026-10-20");
  const sidebarYtd = rangeFromYearMonth("2026", "", now);
  assert.equal(sidebarYtd.startDate, "2026-01-01");
  assert.notEqual(period.startDate, sidebarYtd.startDate);
});

test("highest/top flags sort; sales book questions skip scorecard and dual MTD+YTD", function () {
  assert.equal(wantsHighestSales("highest salesman today"), true);
  assert.equal(wantsHighestSales("top 3 reps"), true);
  assert.equal(wantsHighestSales("sales today"), false);
  assert.equal(isAskSalesBookQuestion("sales today"), true);
  assert.equal(isAskSalesBookQuestion("What is YTD GP% on invoices?"), false);
  assert.equal(
    isAskSalesBookQuestion("What are our combined YTD and MTD sales for September 2026 across all my tenants?"),
    false
  );
});
