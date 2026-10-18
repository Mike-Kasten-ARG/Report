import test from "node:test";
import assert from "node:assert/strict";
import {
  formatSignedInt,
  formatSignedMoney,
  formatSignedNumber,
  formatSignedPct,
  hasUglyNegative,
  snappedZero,
} from "./formatSigned";

test("near-zero money never shows --0 or -$0", function () {
  assert.equal(formatSignedMoney(-0.004), "$0.00");
  assert.equal(formatSignedMoney(-0), "$0.00");
  assert.equal(formatSignedMoney(0), "$0.00");
  assert.equal(formatSignedMoney(-0.4, { digits: 0 }), "$0");
  assert.equal(hasUglyNegative(formatSignedMoney(-0.004)), false);
  assert.equal(hasUglyNegative(formatSignedMoney(-0.4, { compact: true, digits: 0 })), false);
});

test("negative money uses accounting parentheses", function () {
  assert.equal(formatSignedMoney(-1234.5), "($1,234.50)");
  assert.equal(formatSignedMoney(1234.5), "$1,234.50");
  assert.equal(formatSignedMoney(-1500, { compact: true }), "−$1,500");
  assert.equal(formatSignedMoney(25000, { compact: true }), "$25K");
  assert.ok(!formatSignedMoney(-42.1).includes("--"));
  assert.ok(!formatSignedMoney(-42.1).includes("$-"));
});

test("signed number and int use a clear minus, not --0", function () {
  assert.equal(formatSignedNumber(-0.04, { digits: 1 }), "0");
  assert.equal(formatSignedInt(-0.4), "0");
  assert.equal(formatSignedInt(-12), "−12");
  assert.equal(formatSignedNumber(-12.4, { digits: 1 }), "−12.4");
  assert.equal(hasUglyNegative(formatSignedInt(-0.4)), false);
});

test("pct snaps tiny negatives to 0.0%", function () {
  assert.equal(formatSignedPct(-0.0004, true), "0.0%");
  assert.equal(formatSignedPct(-0.082, false), "−8.2%");
  assert.equal(formatSignedPct(8.2, true), "+8.2%");
});

test("snappedZero collapses signed zero", function () {
  assert.equal(snappedZero(-0.004, 2), 0);
  assert.equal(snappedZero(-1.234, 2), -1.23);
});
