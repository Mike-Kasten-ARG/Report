import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { peakMonthInYoyView } from "./trendsPeakMonth";

function read(rel: string) {
  return readFileSync(path.join(process.cwd(), rel), "utf8");
}

function point(month: string, current: number, previous: number, extras?: { currentInvoices?: number; previousInvoices?: number }) {
  return {
    month: month,
    period: "2026-" + month,
    priorPeriod: "2025-" + month,
    current: current,
    previous: previous,
    currentInvoices: extras && extras.currentInvoices != null ? extras.currentInvoices : 0,
    previousInvoices: extras && extras.previousInvoices != null ? extras.previousInvoices : 0,
  };
}

test("peak month in view is the highest bar on the two-year YoY chart", function () {
  const record = peakMonthInYoyView([
    point("06", 3_000_000, 2_800_000),
    point("07", 4_100_000, 3_900_000, { currentInvoices: 40, previousInvoices: 38 }),
    point("08", 3_200_000, 3_000_000),
  ]);
  assert.deepEqual(record, {
    period: "2026-07",
    label: "Jul 2026",
    revenue: 4_100_000,
    invoices: 40,
  });
});

test("peak can be last year when that bar is the highest in view", function () {
  const record = peakMonthInYoyView([
    point("06", 3_000_000, 2_500_000),
    point("07", 4_000_000, 4_670_000, { currentInvoices: 41, previousInvoices: 50 }),
  ]);
  assert.deepEqual(record, {
    period: "2025-07",
    label: "Jul 2025",
    revenue: 4_670_000,
    invoices: 50,
  });
});

test("a historic month outside the YoY series cannot win the peak", function () {
  const yoyMonths = [point("07", 4_100_000, 3_900_000)];
  const record = peakMonthInYoyView(yoyMonths);
  assert.equal(record && record.period, "2026-07");
  assert.equal(record && record.label, "Jul 2026");
  assert.notEqual(record && record.period, "2024-07");
  assert.notEqual(record && record.label, "Jul 2024");
});

test("empty or zero-revenue YoY months yield no peak annotation", function () {
  assert.equal(peakMonthInYoyView([]), null);
  assert.equal(peakMonthInYoyView(null), null);
  assert.equal(peakMonthInYoyView([point("07", 0, 0)]), null);
});

test("trends API computes peak from yoyMonths, not every byMonth key", function () {
  const route = read("app/api/trends/route.ts");
  assert.match(route, /peakMonthInYoyView\(yoyMonths\)/);
  assert.doesNotMatch(route, /Object\.keys\(byMonth\)\.forEach/);
  const page = read("app/invoice-dash/trends/page.tsx");
  assert.match(page, /Peak month in view/);
});
