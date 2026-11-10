import test from "node:test";
import assert from "node:assert/strict";
import { parseContextBucket } from "./contextCustomers";

test("context customer list honors Letters bucket aliases without owning buckets.ts", function () {
  assert.equal(parseContextBucket("0-30"), "1-30");
  assert.equal(parseContextBucket("1-30"), "1-30");
  assert.equal(parseContextBucket("31-60"), "30-60");
  assert.equal(parseContextBucket("120+"), "120+");
  assert.equal(parseContextBucket("all"), null);
  assert.equal(parseContextBucket(""), null);
  assert.equal(parseContextBucket("current"), "current");
});
