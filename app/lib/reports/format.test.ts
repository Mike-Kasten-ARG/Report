import assert from "node:assert/strict";
import { test } from "node:test";
import { asOfLabel, formatScorecardMetric, formatValue, scoreMetricLabel, todayStamp } from "./format";

test("sales scorecard report keeps GP% points and customer counts", function () {
  assert.equal(formatScorecardMetric("gpPct", 19.5, -0.5), "19.5%  -0.5 pts");
  assert.equal(formatScorecardMetric("customers", 584, 2.4), "584  +2.4%");
  assert.equal(formatScorecardMetric("invoices", 1006, null), "1,006");
  assert.equal(formatScorecardMetric("sales", 1187248.53, -45.6), "$1.19M  -45.6%");
});

test("score details use business labels", function () {
  assert.equal(scoreMetricLabel("gpPct"), "GP%");
  assert.equal(scoreMetricLabel("avgInvoice"), "Avg invoice");
  assert.equal(scoreMetricLabel("onTime"), "On-time pay");
  assert.equal(scoreMetricLabel("conversion"), "Quote conversion");
  assert.equal(scoreMetricLabel("fill", { short: "Fill" }), "Fill");
});

test("report text values format ISO timestamps in ET", function () {
  assert.equal(formatValue("2026-10-21T19:42:00Z"), "Oct 21, 2026 3:42 PM ET");
  assert.equal(formatValue("Acme"), "Acme");
});

test("report stamps use the New York calendar day", function () {
  const lateUtc = new Date("2026-10-22T01:30:00Z");
  assert.equal(todayStamp(lateUtc), "2026-10-21");
  assert.equal(asOfLabel({ year: "all", month: "all" }, lateUtc), "Oct 2026");
  assert.equal(asOfLabel({ year: "2025", month: "3" }, lateUtc), "Mar 2025");
});
