import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  formatMetricChange,
  formatMetricCurrent,
  formatScorecardMetricEntry,
  resolveMetricUnit,
  scorecardMetricEntries,
} from "./metricUnits";

test("sales scorecard units keep margin in points and customers as a count", function () {
  const metrics = {
    sales: { id: "sales", current: 1250000, yoyPct: 4.2 },
    gp: { id: "gp", current: 243750, yoyPct: 1.1 },
    gpPct: { id: "gpPct", current: 19.5, yoyPct: -0.6 },
    customers: { id: "customers", current: 578, yoyPct: -3.4 },
    avgInvoice: { id: "avgInvoice", current: 2163, yoyPct: 8.0 },
  };
  const entries = scorecardMetricEntries(metrics, 6);
  assert.deepEqual(
    entries.map(function (row) {
      return row.label;
    }),
    ["Sales $", "GP $", "GP%", "Customers", "Avg inv"]
  );
  const byLabel: Record<string, string> = {};
  for (let i = 0; i < entries.length; i++) byLabel[entries[i].label] = entries[i].value;
  assert.match(byLabel["GP%"], /19\.5%/);
  assert.match(byLabel["GP%"], /−0\.6 pts|−0.6 pts/);
  assert.ok(byLabel["GP%"].indexOf("−60.0%") < 0);
  assert.ok(byLabel["GP%"].indexOf("-60.0%") < 0);
  assert.match(byLabel.Customers, /^578/);
  assert.ok(byLabel.Customers.indexOf("$578") < 0);
  assert.match(byLabel.Customers, /−3\.4%|-3\.4%/);
  assert.match(byLabel["Sales $"], /\$/);
  assert.match(byLabel["Avg inv"], /\$/);
});

test("unit mapping is by metric id, not magnitude", function () {
  assert.equal(resolveMetricUnit({ id: "customers" }, "customers").current, "count");
  assert.equal(resolveMetricUnit({ id: "gpPct" }, "gpPct").change, "pts");
  assert.equal(resolveMetricUnit({ id: "invoices" }).current, "count");
  assert.equal(resolveMetricUnit({ id: "growth" }).change, "pts");
  assert.equal(resolveMetricUnit({ id: "fill" }).current, "pct");
  assert.equal(resolveMetricUnit({ id: "onTime" }).change, "pts");
  assert.equal(formatMetricCurrent(578, resolveMetricUnit({ id: "customers" })), "578");
  assert.equal(formatMetricCurrent(19.5, resolveMetricUnit({ id: "gpPct" })), "19.5%");
  assert.equal(formatMetricChange(-0.6, resolveMetricUnit({ id: "gpPct" })), "−0.6 pts");
  assert.equal(formatMetricChange(0.8, resolveMetricUnit({ id: "gpPct" })), "+0.8 pts");
  const unknown = resolveMetricUnit({ current: 578 }, "headcount");
  assert.equal(unknown.current, "count");
  assert.equal(formatMetricCurrent(578, unknown), "578");
});

test("declared format and aliases win over the old money-if-over-20 heuristic", function () {
  const aliased = formatScorecardMetricEntry({ current: 19.5, yoyPct: -0.6 }, "margin");
  assert.ok(aliased);
  assert.equal(aliased.label, "GP%");
  assert.match(aliased.value, /19\.5%/);
  assert.match(aliased.value, /pts/);
  const declared = resolveMetricUnit({ format: "int", name: "Stops" }, "stops");
  assert.equal(declared.current, "count");
  assert.equal(formatMetricCurrent(221, declared), "221");
  const leftover = resolveMetricUnit({ current: 578 }, "mystery");
  assert.equal(leftover.current, "number");
  assert.ok(formatMetricCurrent(578, leftover).indexOf("$") < 0);
});

test("report layout and CSV use the shared unit map, not a magnitude heuristic", function () {
  const layout = readFileSync(join(process.cwd(), "app/lib/reports/layout.ts"), "utf8");
  const csv = readFileSync(join(process.cwd(), "app/lib/reports/exportCsv.ts"), "utf8");
  assert.match(layout, /scorecardMetricEntries/);
  assert.doesNotMatch(layout, /Math\.abs\(Number\(current\)\) > 20/);
  assert.match(csv, /formatScorecardMetricEntry/);
});
