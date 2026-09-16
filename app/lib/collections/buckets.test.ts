import test from "node:test";
import assert from "node:assert/strict";
import {
  COLLECTIONS_BUCKETS,
  collectionsBucketHref,
  collectionsBucketLabel,
  parseCollectionsBucket,
} from "./buckets";

test("homepage drill buckets are the locked Collections 1.0 set", function () {
  assert.deepEqual(COLLECTIONS_BUCKETS, ["0-30", "30-60", "60-90", "90-120", "120+"]);
});

test("parseCollectionsBucket treats omit/all as unfiltered", function () {
  assert.equal(parseCollectionsBucket(null), null);
  assert.equal(parseCollectionsBucket(""), null);
  assert.equal(parseCollectionsBucket("all"), null);
  assert.equal(parseCollectionsBucket("ALL"), null);
  assert.equal(parseCollectionsBucket("unknown"), null);
});

test("parseCollectionsBucket accepts locked values and close aliases", function () {
  assert.equal(parseCollectionsBucket("0-30"), "0-30");
  assert.equal(parseCollectionsBucket("1-30"), "0-30");
  assert.equal(parseCollectionsBucket("30-60"), "30-60");
  assert.equal(parseCollectionsBucket("31-60"), "30-60");
  assert.equal(parseCollectionsBucket("90-120"), "90-120");
  assert.equal(parseCollectionsBucket("91-150"), "90-120");
  assert.equal(parseCollectionsBucket("120+"), "120+");
  assert.equal(parseCollectionsBucket("150+"), "120+");
  assert.equal(parseCollectionsBucket(" 60-90 "), "60-90");
});

test("letters drill href keeps bucket query contract", function () {
  assert.equal(collectionsBucketHref(null), "/collections/letters");
  assert.equal(collectionsBucketHref("90-120"), "/collections/letters?bucket=90-120");
  assert.equal(collectionsBucketHref("120+"), "/collections/letters?bucket=120%2B");
  assert.equal(collectionsBucketLabel(null), "All aging");
  assert.equal(collectionsBucketLabel("0-30"), "0-30 days");
});
