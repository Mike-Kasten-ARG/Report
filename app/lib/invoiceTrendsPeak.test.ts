import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { peakMonthForYears, peakMonthInChart, trendMonthLabel } from "./invoiceTrendsPeak";

function read(rel: string) {
  return readFileSync(path.join(process.cwd(), rel), "utf8");
}

test("trend month labels stay Month YYYY", function () {
  assert.equal(trendMonthLabel("2024-07"), "Jul 2024");
  assert.equal(trendMonthLabel("2026-01"), "Jan 2026");
});

test("peak month for chart years ignores earlier history", function () {
  const byMonth = {
    "2024-07": { revenue: 4670000, invoices: 1200 },
    "2025-03": { revenue: 2100000, invoices: 800 },
    "2025-07": { revenue: 3100000, invoices: 900 },
    "2026-04": { revenue: 2800000, invoices: 850 },
  };
  const peak = peakMonthForYears(byMonth, [2026, 2025]);
  assert.ok(peak);
  assert.equal(peak.period, "2025-07");
  assert.equal(peak.label, "Jul 2025");
  assert.equal(peak.revenue, 3100000);
  assert.notEqual(peak.period, "2024-07");
});

test("peak month in the drawn YoY bars uses current and prior series only", function () {
  const yoyMonths = [
    { period: "2026-01", priorPeriod: "2025-01", current: 100, previous: 90 },
    { period: "2026-07", priorPeriod: "2025-07", current: 200, previous: 400 },
    { period: "2026-08", priorPeriod: "2025-08", current: 150, previous: 140 },
  ];
  const peak = peakMonthInChart(yoyMonths);
  assert.ok(peak);
  assert.equal(peak.period, "2025-07");
  assert.equal(peak.label, "Jul 2025");
  assert.equal(peak.revenue, 400);
});

test("Trends API and page scope Peak month in view to the chart years", function () {
  const api = read("app/api/trends/route.ts");
  const page = read("app/invoice-dash/trends/page.tsx");
  assert.match(api, /peakMonthForYears/);
  assert.match(api, /compareYear,\s*priorYear/);
  assert.doesNotMatch(api, /Object\.keys\(byMonth\)\.forEach/);
  assert.match(page, /peakMonthInChart/);
  assert.match(page, /Peak month in view/);
});
