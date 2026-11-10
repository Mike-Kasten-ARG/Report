import assert from "node:assert/strict";
import { test } from "node:test";
import { lateInboundMetric } from "./executiveExceptions";
import { agedMissingDuePredicateSql, lateOpenPredicateSql, pastDuePredicateSql } from "./purchasingQuery";

test("morning brief names past promise and age-only rows separately", function () {
  const metric = lateInboundMetric({
    overdueOpenPos: 377,
    pastPromisePos: 0,
    agedNoDuePos: 344,
    openPoCount: 900,
    openPoValue: 120000,
  });
  assert.equal(metric.indexOf("past promise") < 0, true);
  assert.equal(metric.indexOf("344 open POs aged 14+ days with no promise date") >= 0, true);
});

test("a confirmed miss stays past promise", function () {
  const metric = lateInboundMetric({
    overdueOpenPos: 12,
    pastPromisePos: 12,
    agedNoDuePos: 0,
    openPoCount: 40,
    openPoValue: 5000,
  });
  assert.equal(metric.indexOf("12 open POs past promise") >= 0, true);
  assert.equal(metric.indexOf("no promise date") < 0, true);
});

test("age fallback still requires a missing due date", function () {
  const past = pastDuePredicateSql("COALESCE(req, est)");
  const aged = agedMissingDuePredicateSql("COALESCE(req, est)", "po_date", 14);
  const either = lateOpenPredicateSql("COALESCE(req, est)", "po_date", 14);
  assert.equal(past, "(COALESCE(req, est)) < CURRENT_DATE");
  assert.equal(aged.indexOf("IS NULL") >= 0, true);
  assert.equal(either.indexOf(past) >= 0, true);
  assert.equal(either.indexOf(aged) >= 0, true);
  assert.equal(lateOpenPredicateSql(null, "po_date", 14), "po_date <= (CURRENT_DATE - 14)");
});
