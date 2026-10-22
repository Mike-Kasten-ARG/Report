import assert from "node:assert/strict";
import { test } from "node:test";
import { suggestAskTools } from "../askEval";
import {
  askPeriodLocked,
  deniedAskTenantFromQuestion,
  isAskByBranchQuestion,
  isAskSalesBookQuestion,
  isAskTopCustomersQuestion,
  mondayOnOrBefore,
  namedRepFromQuestion,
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

test("this week is Monday through today; last week is the prior Mon–Sun", function () {
  const tue = new Date("2026-10-20T16:00:00Z");
  assert.equal(mondayOnOrBefore("2026-10-20"), "2026-10-19");
  const week = resolveAskPeriod("sales this week", {}, tue);
  assert.equal(week.key, "this_week");
  assert.equal(week.startDate, "2026-10-19");
  assert.equal(week.endDate, "2026-10-20");
  const last = resolveAskPeriod("sales last week", {}, tue);
  assert.equal(last.key, "last_week");
  assert.equal(last.startDate, "2026-10-12");
  assert.equal(last.endDate, "2026-10-18");
  const sun = resolveAskPeriod("this week sales", {}, new Date("2026-10-18T16:00:00Z"));
  assert.equal(sun.startDate, "2026-10-12");
  assert.equal(sun.endDate, "2026-10-18");
});

test("yday, last year, named months, and Q3 resolve in America/New_York", function () {
  const now = new Date("2026-10-20T16:00:00Z");
  const yday = resolveAskPeriod("sales yday", {}, now);
  assert.equal(yday.key, "yesterday");
  assert.equal(yday.startDate, "2026-10-19");
  const lastYear = resolveAskPeriod("sales last year", {}, now);
  assert.equal(lastYear.key, "last_year");
  assert.equal(lastYear.startDate, "2025-01-01");
  assert.equal(lastYear.endDate, "2025-12-31");
  const sep = resolveAskPeriod("sales September", {}, now);
  assert.equal(sep.key, "month");
  assert.equal(sep.startDate, "2026-09-01");
  assert.equal(sep.endDate, "2026-09-30");
  const sepYear = resolveAskPeriod("sales Sep 2026", {}, now);
  assert.equal(sepYear.startDate, "2026-09-01");
  assert.equal(sepYear.endDate, "2026-09-30");
  const q3 = resolveAskPeriod("sales Q3", {}, now);
  assert.equal(q3.key, "quarter");
  assert.equal(q3.startDate, "2026-07-01");
  assert.equal(q3.endDate, "2026-09-30");
});

test("unknown phrasing does not silently fall back to unlabeled YTD", function () {
  const now = new Date("2026-10-20T16:00:00Z");
  const assumed = resolveAskPeriod("how are sales looking", { year: "2026", month: "all" }, now);
  assert.equal(assumed.assumed, true);
  assert.match(assumed.label, /Assumed YTD/);
  assert.match(assumed.label, /2026-01-01/);
  assert.match(assumed.label, /2026-10-20/);
  const sidebar = resolveAskPeriod("sales please", { year: "2026", month: "9" }, now);
  assert.equal(sidebar.assumed, true);
  assert.match(sidebar.label, /Assumed/);
  assert.equal(sidebar.startDate, "2026-09-01");
  const today = resolveAskPeriod("sales today", { year: "2026", month: "all" }, now);
  assert.equal(today.assumed, undefined);
  assert.equal(today.label, "Today");
});

test("get_sales is picked for sell, revenue, invoiced, and slaes typos", function () {
  const questions = [
    "how much did we sell",
    "revenue today",
    "what was invoiced this month",
    "slaes today",
  ];
  for (let i = 0; i < questions.length; i++) {
    assert.equal(isAskSalesBookQuestion(questions[i]), true, questions[i]);
    const tools = suggestAskTools(questions[i]);
    assert.equal(tools.indexOf("get_sales") >= 0, true, questions[i] + " tools " + tools.join(","));
  }
  assert.equal(isAskSalesBookQuestion("What is YTD GP% on invoices?"), false);
  assert.equal(suggestAskTools("What is YTD GP% on invoices?").indexOf("get_sales") < 0, true);
});

test("sales book routing is total/by-rep only; why-down, top customers, and budget keep their tools", function () {
  assert.equal(isAskSalesBookQuestion("Why are sales down"), false);
  assert.deepEqual(suggestAskTools("Why are sales down"), ["get_kpi_why_down"]);
  assert.equal(isAskSalesBookQuestion("top customers by sales"), false);
  const top = suggestAskTools("top customers by sales");
  assert.equal(top.indexOf("get_top_customers") >= 0, true, top.join(","));
  assert.equal(top.indexOf("get_sales") < 0, true, top.join(","));
  assert.equal(isAskSalesBookQuestion("sales vs budget"), false);
  const budget = suggestAskTools("sales vs budget");
  assert.equal(budget.indexOf("get_gl_overview") >= 0, true, budget.join(","));
  assert.equal(budget.indexOf("get_sales") < 0, true, budget.join(","));
  assert.equal(isAskSalesBookQuestion("sales by salesman"), true);
  assert.equal(isAskSalesBookQuestion("YTD sales"), true);
  assert.equal(isAskTopCustomersQuestion("top 10 customers ytd"), true);
  assert.equal(isAskTopCustomersQuestion("top 10 customers mtd"), true);
  assert.equal(isAskSalesBookQuestion("top 10 customers ytd"), false);
  assert.equal(isAskSalesBookQuestion("top 10 customers mtd"), false);
  const topYtd = suggestAskTools("top 10 customers ytd");
  assert.equal(topYtd.indexOf("get_top_customers") >= 0, true, topYtd.join(","));
  assert.equal(topYtd.indexOf("get_sales") < 0, true, topYtd.join(","));
  assert.equal(isAskByBranchQuestion("sales by branch ytd"), true);
  assert.equal(isAskSalesBookQuestion("sales by branch ytd"), false);
  assert.equal(isAskSalesBookQuestion("sales by branch mtd"), false);
  assert.equal(suggestAskTools("sales by branch ytd").indexOf("get_sales") < 0, true);
  assert.equal(isAskSalesBookQuestion("what were sales on 2026-10-16"), true);
  assert.equal(namedRepFromQuestion("sales for tina white YTD"), "tina white");
  assert.equal(namedRepFromQuestion("sales for paul raines this month"), "paul raines");
  assert.equal(namedRepFromQuestion("how much did mark fields sell last month"), "mark fields");
  assert.equal(namedRepFromQuestion("sales for March 2026"), null);
  assert.equal(namedRepFromQuestion("tina white sales today"), "tina white");
  assert.equal(namedRepFromQuestion("what did mark fields sell YTD"), "mark fields");
  assert.equal(namedRepFromQuestion("top reps YTD including tammie knight"), "tammie knight");
  assert.equal(namedRepFromQuestion("compare my sales to dana england YTD"), "dana england");
  assert.equal(namedRepFromQuestion("show me tina white's sales this month"), null);
  assert.equal(deniedAskTenantFromQuestion("show me SUP sales YTD", ["cpg", "bf"]), "SUP");
  assert.equal(deniedAskTenantFromQuestion("SUP total sales this year", ["cpg"]), "SUP");
  assert.equal(deniedAskTenantFromQuestion("CPG sales last 7 days", ["cpg"]), null);
  assert.equal(deniedAskTenantFromQuestion("SUP top reps YTD", ["sup", "cpg"]), null);
});

test("US dates and YTD through today resolve; unrecognized stays labeled Assumed YTD", function () {
  const now = new Date("2026-10-20T16:00:00Z");
  const us = resolveAskPeriod("sales 10/16/2026", {}, now);
  assert.equal(us.key, "custom");
  assert.equal(us.startDate, "2026-10-16");
  assert.equal(us.endDate, "2026-10-16");
  const usRange = resolveAskPeriod("sales from 10/01/2026 to 10/15/2026", {}, now);
  assert.equal(usRange.startDate, "2026-10-01");
  assert.equal(usRange.endDate, "2026-10-15");
  const ytdThrough = resolveAskPeriod("YTD through today", {}, now);
  assert.equal(ytdThrough.key, "ytd");
  assert.equal(ytdThrough.label, "YTD");
  assert.equal(ytdThrough.startDate, "2026-01-01");
  assert.equal(ytdThrough.endDate, "2026-10-20");
  const q1 = resolveAskPeriod("sales Q1", {}, now);
  assert.equal(q1.startDate, "2026-01-01");
  assert.equal(q1.endDate, "2026-03-31");
  const q4 = resolveAskPeriod("sales Q4 2025", {}, now);
  assert.equal(q4.startDate, "2025-10-01");
  assert.equal(q4.endDate, "2025-12-31");
});

test("periodLocked is only for explicit sales-book periods", function () {
  const now = new Date("2026-10-20T16:00:00Z");
  assert.equal(askPeriodLocked(resolveAskPeriod("sales today", {}, now), true), true);
  assert.equal(askPeriodLocked(resolveAskPeriod("how are sales looking", {}, now), true), false);
  assert.equal(askPeriodLocked(resolveAskPeriod("GP% in 2025", {}, now), false), false);
  assert.equal(askPeriodLocked(resolveAskPeriod("sales today", {}, now), false), false);
  const last7 = resolveAskPeriod("sales last 7 days", {}, now);
  assert.equal(last7.key, "last_n_days");
  assert.equal(last7.startDate, "2026-10-14");
  assert.equal(last7.endDate, "2026-10-20");
  assert.equal(askPeriodLocked(last7, true), true);
  assert.equal(isAskSalesBookQuestion("sales last 7d"), true);
  assert.equal(isAskSalesBookQuestion("what did mark fields sell YTD"), true);
});
