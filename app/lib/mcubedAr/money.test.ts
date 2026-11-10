import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { formatCentsInput, formatCentsUsd, isIntCents, parsePositiveUsdToCents, parseUsdToCents } from "./money";

const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "money.ts"), "utf8");

test("integer cents format as grouped USD without float division", function () {
  assert.equal(formatCentsUsd(0), "$0.00");
  assert.equal(formatCentsUsd(1), "$0.01");
  assert.equal(formatCentsUsd(50), "$0.50");
  assert.equal(formatCentsUsd(123456), "$1,234.56");
  assert.equal(formatCentsUsd(-123456), "-$1,234.56");
  assert.equal(formatCentsUsd(240000), "$2,400.00");
  assert.equal(formatCentsUsd(100000000), "$1,000,000.00");
  assert.equal(formatCentsUsd(undefined), "—");
  assert.equal(formatCentsUsd(12.3), "—");
  assert.equal(formatCentsInput(240000), "2400.00");
  assert.equal(formatCentsInput(-18500), "-185.00");
  assert.equal(isIntCents(110), true);
  assert.equal(isIntCents(1.1), false);
});

test("USD parse uses integer dollars/cents and rejects extra decimals", function () {
  assert.deepEqual(parseUsdToCents("1.10"), { ok: true, cents: 110 });
  assert.deepEqual(parseUsdToCents("$1,234.56"), { ok: true, cents: 123456 });
  assert.deepEqual(parseUsdToCents("2.20"), { ok: true, cents: 220 });
  assert.deepEqual(parseUsdToCents("2.2"), { ok: true, cents: 220 });
  assert.deepEqual(parseUsdToCents("12"), { ok: true, cents: 1200 });
  assert.deepEqual(parseUsdToCents(".50"), { ok: true, cents: 50 });
  assert.deepEqual(parseUsdToCents("($12.00)"), { ok: true, cents: -1200 });
  assert.deepEqual(parseUsdToCents("-12.34"), { ok: true, cents: -1234 });
  assert.equal(parseUsdToCents("").ok, false);
  const extraDecimals = parseUsdToCents("12.345");
  assert.equal(extraDecimals.ok, false);
  if (!extraDecimals.ok) assert.match(extraDecimals.error, /two decimal/);
  assert.equal(parseUsdToCents("abc").ok, false);
  assert.equal(parsePositiveUsdToCents("0").ok, false);
  assert.equal(parsePositiveUsdToCents("-1.00").ok, false);
  assert.deepEqual(parsePositiveUsdToCents("10.00"), { ok: true, cents: 1000 });
  assert.doesNotMatch(src, /parseFloat/);
  assert.doesNotMatch(src, /\* 100\)/);
});

test("classic IEEE drift values still land on exact cents", function () {
  const cases = ["0.10", "0.20", "1.10", "2.20", "19.99", "0.07", "123.45"];
  const expect = [10, 20, 110, 220, 1999, 7, 12345];
  for (let i = 0; i < cases.length; i++) {
    const parsed = parseUsdToCents(cases[i]);
    assert.equal(parsed.ok, true, cases[i]);
    if (parsed.ok) assert.equal(parsed.cents, expect[i], cases[i]);
  }
});
