import assert from "node:assert/strict";
import { test } from "node:test";
import { growthPctFromSpans } from "./growthPct";

test("growth percent is the variance of the two spans", function () {
  assert.equal(growthPctFromSpans(1765, 1000), 76.5);
  assert.equal(growthPctFromSpans(1000, 0), null);
  assert.equal(growthPctFromSpans(900, 1000), -10);
});
