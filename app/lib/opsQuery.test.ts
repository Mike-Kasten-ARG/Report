import assert from "node:assert/strict";
import { test } from "node:test";
import { openBackorderBookTotals, opsKpiWindow } from "./opsQuery";

test("ops fill rate with no year is the same YTD window as the sales scorecard", function () {
  const open = opsKpiWindow(null, null);
  assert.equal(open.kpiLabel, "YTD");
  assert.match(open.ytdStart, /01-01$/);
  assert.equal(opsKpiWindow(2026, null).kpiLabel, "YTD");
  assert.equal(opsKpiWindow(null, 10).kpiLabel, "MTD");
  assert.equal(opsKpiWindow(2026, 10).kpiLabel, "MTD");
});

test("open backorder totals use the full book, not the oldest preview", function () {
  const totals = openBackorderBookTotals(
    { total_rows: 2219, total_open_amt: 2_000_000, total_qty: 9000, total_avg_age: 40 },
    [{ orderNum: "1", orderAge: 272, openAmt: 581861, qtyBo: 10 }]
  );
  assert.equal(totals.lines, 2219);
  assert.equal(totals.previewLines, 1);
  assert.equal(totals.matchingLines, 2219);
  assert.equal(totals.openAmt, 2_000_000);
  assert.equal(totals.orderAge, 40);
  assert.equal(totals.qtyBo, 9000);
});
