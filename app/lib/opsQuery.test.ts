import assert from "node:assert/strict";
import { test } from "node:test";
import { opsKpiWindow } from "./opsQuery";

test("ops fill rate with no year is the same YTD window as the sales scorecard", function () {
  const open = opsKpiWindow(null, null);
  assert.equal(open.kpiLabel, "YTD");
  assert.match(open.ytdStart, /01-01$/);
  assert.equal(opsKpiWindow(2026, null).kpiLabel, "YTD");
  assert.equal(opsKpiWindow(null, 10).kpiLabel, "MTD");
  assert.equal(opsKpiWindow(2026, 10).kpiLabel, "MTD");
});
