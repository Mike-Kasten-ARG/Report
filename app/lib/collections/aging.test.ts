import test from "node:test";
import assert from "node:assert/strict";
import {
  COLLECTIONS_AGING_BUCKETS,
  agingDrillHrefForBucket,
  bucketForDaysPastDue,
  emptyAgingSummary,
  lettersHrefForBucket,
  parseAgingBucket,
  parseAgingSearchParams,
  toHomepageAgingBuckets,
} from "./aging";

test("collections aging buckets are the 1.0 dashboard contract", function () {
  assert.deepEqual(COLLECTIONS_AGING_BUCKETS.slice(), ["0-30", "30-60", "60-90", "90-120", "120+"]);
});

test("days past due maps to inclusive-upper overlapping labels", function () {
  assert.equal(bucketForDaysPastDue(0), "0-30");
  assert.equal(bucketForDaysPastDue(30), "0-30");
  assert.equal(bucketForDaysPastDue(31), "30-60");
  assert.equal(bucketForDaysPastDue(60), "30-60");
  assert.equal(bucketForDaysPastDue(61), "60-90");
  assert.equal(bucketForDaysPastDue(90), "60-90");
  assert.equal(bucketForDaysPastDue(91), "90-120");
  assert.equal(bucketForDaysPastDue(120), "90-120");
  assert.equal(bucketForDaysPastDue(121), "120+");
  assert.equal(bucketForDaysPastDue(400), "120+");
  assert.equal(bucketForDaysPastDue(null), "unknown");
  assert.equal(bucketForDaysPastDue(Number.NaN), "unknown");
});

test("bucket query param accepts the documented names and 120+ encodings", function () {
  assert.equal(parseAgingBucket("0-30"), "0-30");
  assert.equal(parseAgingBucket("30-60"), "30-60");
  assert.equal(parseAgingBucket("60-90"), "60-90");
  assert.equal(parseAgingBucket("90-120"), "90-120");
  assert.equal(parseAgingBucket("120+"), "120+");
  assert.equal(parseAgingBucket("120%2B"), "120+");
  assert.equal(parseAgingBucket("120plus"), "120+");
  assert.equal(parseAgingBucket("all"), null);
  assert.equal(parseAgingBucket(""), null);
  assert.equal(parseAgingBucket("31-60"), null);
  assert.equal(parseAgingBucket("Current"), null);
});

test("parseAgingSearchParams rejects unknown buckets and clamps paging", function () {
  const bad = parseAgingSearchParams(new URLSearchParams("bucket=91-150"));
  assert.equal(bad.ok, false);
  if (!bad.ok) {
    assert.match(bad.error, /bucket=0-30/);
  }
  const good = parseAgingSearchParams(new URLSearchParams("bucket=90-120&includeInvoices=1&limit=9999&offset=-4&q=acme"));
  assert.equal(good.ok, true);
  if (good.ok) {
    assert.equal(good.query.bucket, "90-120");
    assert.equal(good.query.includeInvoices, true);
    assert.equal(good.query.limit, 500);
    assert.equal(good.query.offset, 0);
    assert.equal(good.query.q, "acme");
  }
});

test("letters hrefs use the bucket query param", function () {
  assert.equal(lettersHrefForBucket("0-30"), "/collections/letters?bucket=0-30");
  assert.equal(lettersHrefForBucket("120+"), "/collections/letters?bucket=120%2B");
  assert.equal(agingDrillHrefForBucket("90-120"), "/collections/aging?bucket=90-120");
});

test("homepage buckets mapper is the Coder 4 card contract", function () {
  const mapped = toHomepageAgingBuckets(emptyAgingSummary("2026-09-16"));
  assert.equal(mapped.buckets.length, 5);
  assert.deepEqual(Object.keys(mapped.buckets[0]).sort(), ["currency", "customerCount", "id", "label", "openAmount"]);
  assert.equal(mapped.buckets[0].id, "0-30");
  assert.equal(mapped.buckets[4].id, "120+");
  assert.equal(mapped.buckets[0].currency, "USD");
});
