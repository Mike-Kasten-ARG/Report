import test from "node:test";
import assert from "node:assert/strict";
import {
  BROKEN_PTP_COUNT_PATH,
  INTERIM_BROKEN_PTP,
  brokenPtpForCustomer,
  emptyBrokenPtpLookup,
  fetchBrokenPtpLookup,
  parseBrokenPtpCountPayload,
} from "./brokenPtp";

test("missing customers join as brokenPromiseCount 0", function () {
  const lookup = emptyBrokenPtpLookup();
  assert.equal(lookup.source, "interim");
  assert.equal(lookup.defaultCount, INTERIM_BROKEN_PTP);
  assert.equal(brokenPtpForCustomer(lookup, "C9"), 0);
  assert.equal(BROKEN_PTP_COUNT_PATH, "/api/collections/promises/summary");
});

test("join is byCustomerId[customer.id]?.brokenPromiseCount || 0", function () {
  const lookup = emptyBrokenPtpLookup({
    source: "coder5",
    defaultCount: 0,
    byCustomer: { C1: 3 },
  });
  assert.equal(brokenPtpForCustomer(lookup, "C1"), 3);
  assert.equal(brokenPtpForCustomer(lookup, "C-missing"), 0);
});

test("parseBrokenPtpCountPayload ignores promise lists", function () {
  assert.equal(parseBrokenPtpCountPayload({ promises: [{ customerId: "C1", broken: true }] }), null);
  assert.equal(parseBrokenPtpCountPayload({ customers: [{ id: "X", brokenPromises: [{}, {}] }] }), null);
  assert.deepEqual(parseBrokenPtpCountPayload({ customerId: "C9", brokenPromiseCount: 5 }), { C9: 5 });
});

test("fetchBrokenPtpLookup 404 stays interim without inventing counts", async function () {
  const lookup = await fetchBrokenPtpLookup(async function (input) {
    assert.equal(String(input), BROKEN_PTP_COUNT_PATH);
    return new Response("no", { status: 404 });
  });
  assert.equal(lookup.source, "interim");
  assert.deepEqual(lookup.byCustomer, {});
});
