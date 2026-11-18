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
  assert.equal(parseBrokenPtpCountPayload({ customerId: "C9", brokenPromiseCount: 5 }), null);
});

test("empty { customers: [], byCustomerId: {} } is a live zero map", function () {
  assert.deepEqual(parseBrokenPtpCountPayload({ customers: [], byCustomerId: {} }), {});
  assert.deepEqual(
    parseBrokenPtpCountPayload({
      field: "followUpAt",
      promisedAtField: "promisedAt",
      customers: [],
      byCustomerId: {},
    }),
    {}
  );
});

test("fetchBrokenPtpLookup 200 empty summary is LIVE with zero promises", async function () {
  const lookup = await fetchBrokenPtpLookup(async function (input) {
    assert.equal(String(input), BROKEN_PTP_COUNT_PATH);
    return new Response(JSON.stringify({ customers: [], byCustomerId: {} }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });
  assert.equal(lookup.source, "coder5");
  assert.equal(lookup.status, 200);
  assert.equal(lookup.error, null);
  assert.deepEqual(lookup.byCustomer, {});
  assert.equal(lookup.defaultCount, INTERIM_BROKEN_PTP);
  assert.equal(brokenPtpForCustomer(lookup, "anyone"), 0);
});

test("malformed 200 { customers: [] } alone is not live zeros", function () {
  assert.equal(parseBrokenPtpCountPayload({ customers: [] }), null);
});

test("malformed 200 { byCustomerId: {} } alone is not live zeros", function () {
  assert.equal(parseBrokenPtpCountPayload({ byCustomerId: {} }), null);
  assert.equal(
    parseBrokenPtpCountPayload({
      byCustomerId: { C1: { customerId: "C1", brokenPromiseCount: 3 } },
    }),
    null
  );
});

test("malformed 200 wrong-type published keys stay interim", function () {
  assert.equal(parseBrokenPtpCountPayload({ customers: {}, byCustomerId: {} }), null);
  assert.equal(parseBrokenPtpCountPayload({ customers: [], byCustomerId: [] }), null);
});

test("malformed 200 customers with brokenPromises lists is not live zeros", function () {
  assert.equal(parseBrokenPtpCountPayload({ customers: [{ id: "X", brokenPromises: [{}, {}] }] }), null);
});

test("malformed 200 customer items with no counts stay interim", function () {
  assert.equal(
    parseBrokenPtpCountPayload({
      customers: [{ customerId: "C1" }, { id: "X" }],
      byCustomerId: {},
    }),
    null
  );
});

test("malformed 200 byCustomerId rows missing brokenPromiseCount stay interim", function () {
  assert.equal(
    parseBrokenPtpCountPayload({
      customers: [],
      byCustomerId: { C1: { customerId: "C1", openPromiseCount: 1, pauseChase: false } },
    }),
    null
  );
});

test("fetchBrokenPtpLookup 401 and 403 stay interim", async function () {
  const unauthorized = await fetchBrokenPtpLookup(async function () {
    return new Response("no", { status: 401 });
  });
  assert.equal(unauthorized.source, "interim");
  assert.equal(unauthorized.status, 401);
  assert.deepEqual(unauthorized.byCustomer, {});

  const forbidden = await fetchBrokenPtpLookup(async function () {
    return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 });
  });
  assert.equal(forbidden.source, "interim");
  assert.equal(forbidden.status, 403);
  assert.deepEqual(forbidden.byCustomer, {});
});

test("fetchBrokenPtpLookup malformed 200 stays interim", async function () {
  const customersOnly = await fetchBrokenPtpLookup(async function () {
    return new Response(JSON.stringify({ customers: [] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });
  assert.equal(customersOnly.source, "interim");
  assert.deepEqual(customersOnly.byCustomer, {});

  const mapOnly = await fetchBrokenPtpLookup(async function () {
    return new Response(JSON.stringify({ byCustomerId: {} }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });
  assert.equal(mapOnly.source, "interim");
});

test("fetchBrokenPtpLookup 404 stays interim without inventing counts", async function () {
  const lookup = await fetchBrokenPtpLookup(async function (input) {
    assert.equal(String(input), BROKEN_PTP_COUNT_PATH);
    return new Response("no", { status: 404 });
  });
  assert.equal(lookup.source, "interim");
  assert.deepEqual(lookup.byCustomer, {});
});

test("fetchBrokenPtpLookup failure stays interim / not-live", async function () {
  const missing = await fetchBrokenPtpLookup(async function () {
    return new Response("no", { status: 501 });
  });
  assert.equal(missing.source, "interim");
  assert.equal(missing.status, 501);

  const failed = await fetchBrokenPtpLookup(async function () {
    return new Response(JSON.stringify({ error: "db down" }), { status: 500 });
  });
  assert.equal(failed.source, "interim");
  assert.equal(failed.status, 500);
  assert.match(failed.error || "", /db down/);

  const threw = await fetchBrokenPtpLookup(async function () {
    throw new Error("network down");
  });
  assert.equal(threw.source, "interim");
  assert.equal(threw.status, 0);
  assert.match(threw.error || "", /Something went wrong/);
  assert.doesNotMatch(threw.error || "", /network down/);
});

test("fetchBrokenPtpLookup 200 with rows keeps brokenPromiseCount per customer", async function () {
  const lookup = await fetchBrokenPtpLookup(async function () {
    return new Response(
      JSON.stringify({
        customers: [{ customerId: "C1", brokenPromiseCount: 2, openPromiseCount: 1, pauseChase: false }],
        byCustomerId: {
          C1: { customerId: "C1", brokenPromiseCount: 2, openPromiseCount: 1, pauseChase: false },
          C2: { customerId: "C2", brokenPromiseCount: 0, openPromiseCount: 0, pauseChase: false },
        },
      }),
      { status: 200, headers: { "content-type": "application/json" } }
    );
  });
  assert.equal(lookup.source, "coder5");
  assert.equal(brokenPtpForCustomer(lookup, "C1"), 2);
  assert.equal(brokenPtpForCustomer(lookup, "C2"), 0);
  assert.equal(brokenPtpForCustomer(lookup, "C-missing"), 0);
});
