import assert from "node:assert/strict";
import { test } from "node:test";
import { asOfLabel, formatScorecardMetric, formatScoreCompareCaption, formatValue, isPctDeltaField, scoreMetricLabel, todayStamp } from "./format";

test("level percents omit the plus; signed YoY deltas keep it", function () {
  assert.equal(formatValue(0.562, "pct"), "56.2%");
  assert.equal(formatValue(56.2, "pct"), "56.2%");
  assert.equal(formatValue(0.183, "pct"), "18.3%");
  assert.equal(formatValue(19.5, "pct"), "19.5%");
  assert.equal(formatValue(0.4, "pct"), "40.0%");
  assert.notEqual(String(formatValue(0.562, "pct"))[0], "+");
  assert.equal(formatScorecardMetric("customers", 584, 2.4), "584  +2.4%");
  assert.equal(formatScorecardMetric("sales", 1187248.53, -45.6), "$1.19M  -45.6%");
  assert.equal(isPctDeltaField({ path: "growthPct", label: "YoY" }), true);
  assert.equal(isPctDeltaField({ path: "fillRate", label: "Fill rate" }), false);
  assert.equal(formatValue(0.024, "pct", { path: "ytdVsLytdPct", label: "Growth" }), "+2.4%");
  assert.equal(formatValue(0.562, "pct", { path: "fillRate", label: "Fill rate" }), "56.2%");
});

test("score compare caption names the score and says versus for LYTD / LY / budget windows", function () {
  assert.equal(formatScoreCompareCaption(72.4, "LYTD"), "Score 72.4 · versus LYTD");
  assert.equal(formatScoreCompareCaption(72.4, "LMTD"), "Score 72.4 · versus LMTD");
  assert.equal(formatScoreCompareCaption(88, "LY"), "Score 88.0 · versus LY");
  assert.equal(formatScoreCompareCaption(64.2, "budget"), "Score 64.2 · versus budget");
  assert.equal(formatScoreCompareCaption(72.4, "Ada Cole"), "Score 72.4 · Ada Cole");
  assert.equal(formatScoreCompareCaption(null, "LYTD"), "LYTD");
  assert.equal(formatScoreCompareCaption(null, ""), "Sales scorecard");
});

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
  assert.equal(formatValue("2026-10-23T00:00:00.000Z"), "Oct 23, 2026");
  assert.equal(formatValue("2026-10-23"), "Oct 23, 2026");
  assert.equal(formatValue("Acme"), "Acme");
});

test("report stamps use the New York calendar day", function () {
  const lateUtc = new Date("2026-10-22T01:30:00Z");
  assert.equal(todayStamp(lateUtc), "2026-10-21");
  assert.equal(todayStamp(new Date("2026-10-23T02:30:00.000Z")), "2026-10-22");
  assert.equal(asOfLabel({ year: "all", month: "all" }, lateUtc), "Oct 2026");
  assert.equal(asOfLabel({ year: "2025", month: "3" }, lateUtc), "Mar 2025");
});
