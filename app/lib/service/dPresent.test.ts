import assert from "node:assert/strict";
import { test } from "node:test";
import { loadEstimateForCustomer, type FetchLike } from "./dPresent";
import { formatServiceDateTime, formatServiceLongDate } from "./dView";

function jsonOk(body: unknown): { ok: true; json: () => Promise<unknown> } {
  return {
    ok: true,
    json: async function () {
      return body;
    },
  };
}

function jsonErr(statusOk: false, body: unknown): { ok: false; json: () => Promise<unknown> } {
  return {
    ok: statusOk,
    json: async function () {
      return body;
    },
  };
}

const settings = { companyName: "Maple Grove", timezone: "America/New_York" };

test("present load POSTs /present before returning a draft with prices", async function () {
  const calls: { url: string; method: string }[] = [];
  const draft = { id: "est-1", status: "draft", options: [{ totals: { total: 1323.55 } }] };
  const presented = { id: "est-1", status: "presented", options: [{ totals: { total: 1323.55 }, snappedAt: "2026-11-20T16:00:00Z" }] };
  const fetcher: FetchLike = async function (url, init) {
    const method = (init && init.method) || "GET";
    calls.push({ url: url, method: method });
    if (method === "POST" && url.indexOf("/present") >= 0) {
      return jsonOk({ estimate: presented });
    }
    return jsonOk({ estimate: draft, settings: settings });
  };
  const loaded = await loadEstimateForCustomer("est-1", fetcher);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].method, "GET");
  assert.match(calls[0].url, /view=present/);
  assert.equal(calls[1].method, "POST");
  assert.ok(calls[1].url.endsWith("/est-1/present"));
  assert.equal(loaded.estimate.status, "presented");
  assert.notEqual(loaded.estimate.status, "draft");
});

test("present load does not POST when the estimate is already presented", async function () {
  const calls: string[] = [];
  const presented = { id: "est-1", status: "presented", options: [] };
  const fetcher: FetchLike = async function (url, init) {
    calls.push((init && init.method) || "GET");
    if (init && init.method === "POST") {
      throw new Error("must not present again");
    }
    return jsonOk({ estimate: presented, settings: settings });
  };
  const loaded = await loadEstimateForCustomer("est-1", fetcher);
  assert.deepEqual(calls, ["GET"]);
  assert.equal(loaded.estimate.status, "presented");
});

test("present load does not POST for sold or declined", async function () {
  for (const status of ["sold", "declined"]) {
    let posts = 0;
    const fetcher: FetchLike = async function (_url, init) {
      if (init && init.method === "POST") posts += 1;
      return jsonOk({ estimate: { id: "est-1", status: status }, settings: settings });
    };
    const loaded = await loadEstimateForCustomer("est-1", fetcher);
    assert.equal(posts, 0, status);
    assert.equal(loaded.estimate.status, status);
  }
});

test("present load never returns a draft when POST /present fails", async function () {
  const fetcher: FetchLike = async function (url, init) {
    if (init && init.method === "POST") {
      return jsonErr(false, { error: "Could not lock prices" });
    }
    return jsonOk({ estimate: { id: "est-1", status: "draft" }, settings: settings });
  };
  await assert.rejects(function () {
    return loadEstimateForCustomer("est-1", fetcher);
  }, /lock prices/);
});

test("invoice and estimate dates share the long form in the company zone", function () {
  assert.equal(formatServiceLongDate("2026-11-20", "America/New_York"), "Friday, November 20, 2026");
  assert.equal(formatServiceLongDate("2026-11-20", "UTC"), "Friday, November 20, 2026");
});

test("signed time uses the company timezone, not UTC", function () {
  // 05:00 UTC on 15 Jan 2026 is midnight Eastern.
  const instant = "2026-01-15T05:00:00.000Z";
  const ny = formatServiceDateTime(instant, "America/New_York");
  const utc = formatServiceDateTime(instant, "UTC");
  assert.match(ny, /Thursday, January 15, 2026/);
  assert.match(ny, /12:00 AM/);
  assert.match(utc, /5:00 AM/);
  assert.notEqual(ny, utc);
});
