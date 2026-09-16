import test from "node:test";
import assert from "node:assert/strict";
import { percentileRank } from "./customerScorecard";
import {
  DEFAULT_SALESPERSON_SCORE_WEIGHTS,
  SALESPERSON_SCORE_METRICS,
  buildSalespersonScore,
  emptySalespersonScoreLocks,
  normalizeSalespersonScoreWeights,
  salespersonCompositeScore,
  setSalespersonScoreWeight,
  sumSalespersonWeights,
} from "./salespersonScorecard";

test("salesperson scorecard has exactly 5 metrics totaling 100%", function () {
  assert.equal(SALESPERSON_SCORE_METRICS.length, 5);
  assert.equal(sumSalespersonWeights(DEFAULT_SALESPERSON_SCORE_WEIGHTS), 100);
  const ids = SALESPERSON_SCORE_METRICS.map(function (row) {
    return row.id;
  }).sort();
  assert.deepEqual(ids, ["gp", "gpPct", "growth", "invoices", "sales"]);
});

test("normalize redistributes weights to 100 integer points", function () {
  const next = normalizeSalespersonScoreWeights({ sales: 50, gp: 50, growth: 50, invoices: 0, gpPct: 0 });
  assert.equal(sumSalespersonWeights(next), 100);
  assert.equal(next.invoices, 0);
  assert.equal(next.gpPct, 0);
});

test("slider lock keeps other weights at 100%", function () {
  const locked = emptySalespersonScoreLocks();
  locked.sales = true;
  const next = setSalespersonScoreWeight(DEFAULT_SALESPERSON_SCORE_WEIGHTS, "gp", 40, locked);
  assert.equal(next.sales, 20);
  assert.equal(next.gp, 40);
  assert.equal(sumSalespersonWeights(next), 100);
});

test("composite is weighted peer percentiles", function () {
  const score = salespersonCompositeScore(
    { sales: 80, gp: 60, growth: 40, invoices: 20, gpPct: 100 },
    { sales: 20, gp: 20, growth: 20, invoices: 20, gpPct: 20 }
  );
  assert.equal(score, 60);
});

test("missing metrics redistribute usable slider weight", function () {
  const built = buildSalespersonScore({
    percentiles: { sales: 80, gp: 50, growth: null, invoices: 40, gpPct: 20 },
    weights: DEFAULT_SALESPERSON_SCORE_WEIGHTS,
    peers: { sales: 10, gp: 10, growth: 0, invoices: 10, gpPct: 8 },
    raw: { sales: 1000, gp: 200, growth: null, invoices: 12, gpPct: 20 },
  });
  assert.equal(built.usableWeight, 80);
  assert.equal(built.metrics.growth.missing, true);
  assert.equal(built.metrics.growth.contribution, 0);
  assert.equal(built.metrics.sales.effectiveWeight, 25);
  assert.equal(built.score, 47.5);
});

test("percentile rank matches customer/vendor scorecards", function () {
  assert.equal(percentileRank([1, 2, 3], 3), 100);
  assert.equal(percentileRank([10], 10), 100);
  assert.equal(percentileRank([1, 2, 3], 1), 0);
});
