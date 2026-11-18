import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  gpPctFromSums,
  shapeAskExecutiveOverview,
  shapeAskSalesScorecard,
  shapeAskSalespersonScorecard,
} from "./askToolShape";
import { defaultAskYear } from "./years";

test("gpPctFromSums is GP / sales, not YoY or contribution", function () {
  assert.equal(gpPctFromSums(582064.54, 960529.75), 60.6);
  assert.equal(gpPctFromSums(0, 100), 0);
  assert.equal(gpPctFromSums(10, 0), null);
});

test("defaultAskYear uses the NY calendar year when omitted", function () {
  assert.equal(defaultAskYear("", new Date("2026-10-18T16:00:00Z")), "2026");
  assert.equal(defaultAskYear("all", new Date("2026-10-18T16:00:00Z")), "2026");
  assert.equal(defaultAskYear("2025"), "2025");
});

test("exec overview keeps MTD and YTD on their own windows", function () {
  const shaped = shapeAskExecutiveOverview({
    mtd: 752769.68,
    ytd: 13402990.54,
    thisWeek: 346992.04,
    lastWeek: 585172.21,
    lastWeekToDate: 347205.95,
    thisWeekVsLastWeekPct: (346992.04 - 347205.95) / 347205.95,
    windows: {
      mtdStart: "2026-10-01",
      mtdEnd: "2026-10-18",
      ytdStart: "2026-01-01",
      ytdEnd: "2026-10-18",
      thisWeekStart: "2026-11-08",
      thisWeekEnd: "2026-11-10",
      lastWeekToDateStart: "2026-11-01",
      lastWeekToDateEnd: "2026-11-03",
      lastWeekStart: "2026-11-01",
      lastWeekEnd: "2026-11-07",
    },
    exceptions: [],
  });
  assert.equal(shaped.mtd, 752769.68);
  assert.equal(shaped.ytd, 13402990.54);
  assert.equal(shaped.mtdStart, "2026-10-01");
  assert.equal(shaped.ytdStart, "2026-01-01");
  assert.equal(shaped.thisWeek, 346992.04);
  assert.equal(shaped.lastWeek, 585172.21);
  assert.equal(shaped.lastWeekToDate, 347205.95);
  assert.notEqual(shaped.lastWeekToDate, shaped.lastWeek);
  assert.ok(Math.abs(Number(shaped.thisWeekVsLastWeekPct) * 100 + 0.0616) < 0.01);
});

test("salesperson scorecard recomputes GP% and returns every rep row", function () {
  const shaped = shapeAskSalespersonScorecard({
    vsLabel: "LMTD",
    peers: 3,
    selected: {
      salesman: "Top",
      name: "Top",
      code: "14",
      sales: 960529.75,
      gp: 582064.54,
      gpPct: 7.3,
      metrics: { gpPct: { current: 7.3, yoyPct: 7.3, contribution: 7.3 } },
    },
    salespeople: [
      { salesman: "Top", name: "Top", code: "14", sales: 960529.75, gp: 582064.54, gpPct: 7.3 },
      { salesman: "Two", name: "Two", code: "12", sales: 300000, gp: 90000, gpPct: null },
      { salesman: "Three", name: "Three", code: "18", sales: 181436.03, gp: 40000 },
    ],
  });
  assert.equal(shaped.rows.length, 3);
  assert.equal(shaped.rows[0].gpPct, 60.6);
  assert.equal(shaped.rows[1].gpPct, 30);
  assert.equal(shaped.selected && shaped.selected.gpPct, 60.6);
  assert.equal(shaped.rows[2].salesman, "Three");
});

test("salesperson scorecard exposes query period total instead of leaving the model to add rows", function () {
  const shaped = shapeAskSalespersonScorecard({
    ytdStart: "2026-09-01",
    ytdEnd: "2026-09-30",
    sales: 1441965.78,
    gp: 324535.68,
    invoices: 2233,
    rows: [
      { salesman: "06", name: "Six", code: "06", sales: 163072.06, gp: 40000, invoices: 260 },
      { salesman: "04", name: "Four", code: "04", sales: 124625.28, gp: 30000, invoices: 127 },
    ],
  });
  assert.equal(shaped.sales, 1441965.78);
  assert.equal(shaped.periodStart, "2026-09-01");
  assert.equal(shaped.periodEnd, "2026-09-30");
  assert.notEqual(shaped.sales, 163072.06 + 124625.28);
});

test("sales scorecard GP% is GP / sales from metric sums", function () {
  const shaped = shapeAskSalesScorecard({
    grade: "B",
    ytdStart: "2026-09-01",
    ytdEnd: "2026-09-30",
    metrics: {
      sales: { current: 1441965.78, yoyPct: 4.2 },
      gp: { current: 324535.68, yoyPct: 1.1 },
      gpPct: { current: 7.3, yoyPct: 7.3, contribution: 7.3 },
    },
    rows: [
      { salesman: "06", sales: 163072.06, gp: 40000, invoices: 260 },
      { salesman: "04", sales: 124625.28, gp: 30000, invoices: 127 },
    ],
  });
  assert.equal(shaped.sales, 1441965.78);
  assert.equal(shaped.gp, 324535.68);
  assert.equal(shaped.gpPct, 22.5);
  assert.equal(shaped.periodStart, "2026-09-01");
  assert.equal(shaped.rows.length, 2);
  assert.equal(shaped.rows[0].gpPct, 24.5);
});

test("get_sales loads one salesman aggregation and shapes a tied book", function () {
  const src = readFileSync(new URL("./askTools.ts", import.meta.url), "utf8");
  const start = src.indexOf('name: "get_sales"');
  const next = src.indexOf("name: \"get_top_customers\"", start);
  const body = src.slice(start, next > start ? next : start + 2800);
  assert.match(body, /loadInvoiceOverviewSales/);
  assert.match(body, /shapeAskSalesBook/);
  assert.match(body, /runtimeCacheKey/);
  assert.match(body, /cacheKey/);
  assert.match(body, /PICK_ONE_TENANT/);
  assert.doesNotMatch(body, /fallbackTotal/);
  assert.doesNotMatch(body, /callGet\(getSales/);
  assert.doesNotMatch(body, /\/api\/sales/);
  assert.doesNotMatch(body, /LIMIT 20/);
  assert.doesNotMatch(body, /SP skip invoices excluded/);
});
