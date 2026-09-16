import test from "node:test";
import assert from "node:assert/strict";
import {
  BROKEN_PTP_PROMISES_PATH,
  INTERIM_BROKEN_PTP,
  brokenPtpForCustomer,
  emptyBrokenPtpLookup,
  fetchBrokenPtpLookup,
  parseBrokenPtpPayload,
} from "./brokenPtp";

test("interim lookup defaults brokenPtp to 1 without inventing rows", function () {
  const lookup = emptyBrokenPtpLookup();
  assert.equal(lookup.source, "interim");
  assert.equal(lookup.defaultCount, INTERIM_BROKEN_PTP);
  assert.deepEqual(lookup.byCustomer, {});
  assert.equal(brokenPtpForCustomer(lookup, "C9"), 1);
});

test("live lookup uses 0 for customers with no broken PTP rows", function () {
  const lookup = emptyBrokenPtpLookup({
    source: "promises",
    defaultCount: 0,
    byCustomer: { C1: 3 },
  });
  assert.equal(brokenPtpForCustomer(lookup, "C1"), 3);
  assert.equal(brokenPtpForCustomer(lookup, "C-missing"), 0);
});

test("parseBrokenPtpPayload accepts counts map and customer bulk hook", function () {
  assert.deepEqual(parseBrokenPtpPayload({ counts: { A: 2, B: 0 } }), { A: 2, B: 0 });
  const bulk = parseBrokenPtpPayload({
    customers: [
      { id: "X", brokenPromiseCount: 4 },
      { customerId: "Y", brokenPromises: [{}, {}] },
    ],
  });
  assert.equal(bulk.X, 4);
  assert.equal(bulk.Y, 2);
});

test("fetchBrokenPtpLookup uses Coder 5 promises?broken=1 and interims on 404", async function () {
  assert.equal(BROKEN_PTP_PROMISES_PATH, "/api/collections/promises?broken=1");

  const live = await fetchBrokenPtpLookup(async function (input) {
    assert.equal(String(input), BROKEN_PTP_PROMISES_PATH);
    return new Response(
      JSON.stringify({
        field: "followUpAt",
        promises: [
          { customerId: "1001", broken: true },
          { customerId: "1001", status: "broken" },
          { customerId: "1002", broken: true },
        ],
      }),
      { status: 200, headers: { "content-type": "application/json" } }
    );
  });
  assert.equal(live.source, "promises");
  assert.equal(live.defaultCount, 0);
  assert.equal(live.byCustomer["1001"], 2);
  assert.equal(live.byCustomer["1002"], 1);

  const missing = await fetchBrokenPtpLookup(async function () {
    return new Response("no", { status: 404 });
  });
  assert.equal(missing.source, "interim");
  assert.equal(missing.defaultCount, INTERIM_BROKEN_PTP);
  assert.equal(missing.status, 404);

  const unauth = await fetchBrokenPtpLookup(async function () {
    return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });
  });
  assert.equal(unauth.status, 401);
  assert.equal(unauth.source, "interim");
});
