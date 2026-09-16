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

test("interim lookup defaults brokenPtp to 1 without inventing rows", function () {
  const lookup = emptyBrokenPtpLookup();
  assert.equal(lookup.source, "interim");
  assert.equal(lookup.defaultCount, INTERIM_BROKEN_PTP);
  assert.deepEqual(lookup.byCustomer, {});
  assert.equal(brokenPtpForCustomer(lookup, "C9"), 1);
  assert.equal(BROKEN_PTP_COUNT_PATH, null);
});

test("Coder 5 map uses published counts; missing customers stay factor 1", function () {
  const lookup = emptyBrokenPtpLookup({
    source: "coder5",
    defaultCount: INTERIM_BROKEN_PTP,
    byCustomer: { C1: 3 },
  });
  assert.equal(brokenPtpForCustomer(lookup, "C1"), 3);
  assert.equal(brokenPtpForCustomer(lookup, "C-missing"), 1);
});

test("parseBrokenPtpCountPayload ignores promise lists", function () {
  assert.equal(parseBrokenPtpCountPayload({ promises: [{ customerId: "C1", broken: true }] }), null);
  assert.equal(parseBrokenPtpCountPayload({ customers: [{ id: "X", brokenPromises: [{}, {}] }] }), null);
  assert.deepEqual(parseBrokenPtpCountPayload({ customerId: "C9", brokenPtpCount: 5 }), { C9: 5 });
});

test("fetchBrokenPtpLookup is a no-op until BROKEN_PTP_COUNT_PATH is set", async function () {
  let called = false;
  const lookup = await fetchBrokenPtpLookup(async function () {
    called = true;
    return new Response(JSON.stringify({ counts: { C1: 9 } }), { status: 200 });
  });
  assert.equal(called, false);
  assert.equal(lookup.source, "interim");
  assert.equal(lookup.path, null);
});
