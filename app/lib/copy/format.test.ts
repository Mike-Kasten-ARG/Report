import test from "node:test";
import assert from "node:assert/strict";
import {
  COPY,
  formatAlertSeverity,
  formatAsOf,
  formatForecastConfidence,
  formatForecastKind,
  formatLastCalculated,
  formatUiDate,
  formatUiDateRange,
} from "./format";

test("dates use Jan 2024 / Mar 4, 2025 — never 24-01", function () {
  assert.equal(formatUiDate("2024-01"), "Jan 2024");
  assert.equal(formatUiDate("2025-03-04"), "Mar 4, 2025");
  assert.equal(formatUiDateRange("2025-03-01", "2025-03-19"), "Mar 1, 2025 → Mar 19, 2025");
  assert.equal(formatAsOf("2025-03-04"), "As of Mar 4, 2025");
  assert.equal(formatLastCalculated("2025-03-04T14:05:00Z"), "Last calculated Mar 4, 2025 14:05");
  assert.equal(formatUiDate("24-01"), "");
});

test("alert severity is Critical / Warning / Info only", function () {
  assert.equal(formatAlertSeverity("critical"), "Critical");
  assert.equal(formatAlertSeverity("urgent"), "Critical");
  assert.equal(formatAlertSeverity("high"), "Warning");
  assert.equal(formatAlertSeverity("watch"), "Info");
  assert.equal(formatAlertSeverity("soft alert"), "Info");
});

test("forecast copy uses Confidence bands and kind labels", function () {
  assert.equal(formatForecastConfidence("High"), "Rule-based: High");
  assert.equal(formatForecastConfidence("Med"), "Rule-based: Medium");
  assert.equal(formatForecastConfidence("Low"), "Rule-based: Low");
  assert.equal(COPY.ruleBasedConfidenceExplain.indexOf("%") < 0, true);
  assert.equal(formatForecastKind("rules"), "Rule");
  assert.equal(formatForecastKind("trend"), "Trend");
  assert.equal(formatForecastKind("ai"), "AI interpretation");
  assert.equal(COPY.insufficientData, "Insufficient data");
  assert.equal(COPY.forecast, "Forecast");
  assert.equal(COPY.unavailableExceptions.indexOf("unavailable") >= 0, true);
  assert.equal(COPY.unavailableOverdue.indexOf("unavailable") >= 0, true);
  assert.equal(COPY.emptyExceptions.indexOf("No exceptions") >= 0, true);
});
