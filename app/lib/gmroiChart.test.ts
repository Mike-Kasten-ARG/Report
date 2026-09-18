import test from "node:test";
import assert from "node:assert/strict";
import { gmroiDomain, rankGmroiDomain, skuBarFill, toRankChartRows, toSkuBarRows } from "./gmroiChart";

test("toSkuBarRows skips infinite GMROI and numbers remaining SKUs", function () {
  const rows = toSkuBarRows(
    [
      { prod: "INF-1", gmroiInfinite: true, gmroi: null, value: 10 },
      { prod: "A-1", gmroi: 8.5, gmPct: 0.4, turns: 21.25, value: 100, gp12w: 50, vendor: "V1", rank: "A" },
      { prod: "B-1", gmroi: 0.2, value: 80, rank: "B" },
    ],
    10
  );
  assert.equal(rows.length, 2);
  assert.equal(rows[0].label, "A-1");
  assert.equal(rows[0].skuRank, 1);
  assert.equal(rows[0].axisLabel, "#1  A-1");
  assert.equal(rows[0].gmroiLabel, "8.50");
  assert.equal(rows[0].overallRank, "A");
  assert.equal(rows[1].skuRank, 2);
});

test("gmroiDomain keeps Highest and Lowest on independent padded scales", function () {
  const high = gmroiDomain([{ chartGmroi: 12 }, { chartGmroi: 9 }]);
  assert.equal(high[0], 0);
  assert.ok(high[1] > 12);

  const low = gmroiDomain([{ chartGmroi: -2 }, { chartGmroi: 0.4 }]);
  assert.ok(low[0] < -2);
  assert.ok(low[1] > 0.4);
});

test("negative SKUs stay red; high vs low tones stay distinct", function () {
  const neg = skuBarFill("low", -1.2, 0, 10);
  const high = skuBarFill("high", 8, 0, 10);
  const low = skuBarFill("low", 0.3, 0, 10);
  assert.equal(neg.fill, "#ef4444");
  assert.equal(high.fill, "#22c55e");
  assert.equal(low.fill, "#f97316");
  assert.notEqual(String(high.fill), String(low.fill));
});

test("rank chart maps Infinity to a null bar but keeps the Infinity label", function () {
  const rows = toRankChartRows([
    { rank: "A", uniform: 4.2, variable: null, variableInfinite: true },
  ]);
  assert.equal(rows[0].uniform, 4.2);
  assert.equal(rows[0].variable, null);
  assert.equal(rows[0].variableLabel, "Infinity");
  const domain = rankGmroiDomain(rows);
  assert.equal(domain[0], 0);
  assert.ok(domain[1] > 4.2);
});
