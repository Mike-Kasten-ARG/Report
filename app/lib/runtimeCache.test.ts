import assert from "node:assert/strict";
import { test } from "node:test";
import {
  SCORECARD_PEER_CACHE_KIND,
  SCORECARD_PEER_CACHE_TTL_MS,
  SCORECARD_PEER_REVALIDATE_SECONDS,
  SCORECARD_STATEMENT_TIMEOUT,
  customerScorecardPeerCacheKey,
  runtimeCacheClear,
  runtimeCacheGet,
  runtimeCacheGetOrLoad,
  runtimeCacheKey,
  runtimeCacheSet,
  withTenantRuntimeCache,
} from "./runtimeCache";

test("scorecard peer cache keys are tenant-isolated and ignore customer", function () {
  const a = customerScorecardPeerCacheKey({ tenantId: "yb", year: "2026", salesman: "H" });
  const b = customerScorecardPeerCacheKey({ tenantId: "acme", year: "2026", salesman: "H" });
  const same = customerScorecardPeerCacheKey({ tenantId: "yb", year: "2026", salesman: "H" });
  assert.equal(a, same);
  assert.notEqual(a, b);
  assert.equal(a.indexOf(SCORECARD_PEER_CACHE_KIND) >= 0, true);
  assert.equal(a.indexOf("0000189"), -1);
  assert.notEqual(runtimeCacheKey(["tenant", "yb", "x"]), runtimeCacheKey(["tenant", "acme", "x"]));
});

test("short TTL expires; tenants cannot read each other's rows", async function () {
  runtimeCacheClear();
  const now = 1_000_000;
  runtimeCacheSet("tenant|yb|book", { ytd: 672000 }, 1000, now);
  assert.deepEqual(runtimeCacheGet("tenant|yb|book", now + 10), { ytd: 672000 });
  assert.equal(runtimeCacheGet("tenant|acme|book", now + 10), null);
  assert.equal(runtimeCacheGet("tenant|yb|book", now + 1001), null);

  let loads = 0;
  const first = await withTenantRuntimeCache({
    tenantId: "yb",
    key: "peer-book",
    ttlMs: 5000,
    now: now,
    load: async function () {
      loads += 1;
      return { peers: 80 };
    },
  });
  const second = await withTenantRuntimeCache({
    tenantId: "yb",
    key: "peer-book",
    ttlMs: 5000,
    now: now + 10,
    load: async function () {
      loads += 1;
      return { peers: 1 };
    },
  });
  const other = await withTenantRuntimeCache({
    tenantId: "acme",
    key: "peer-book",
    ttlMs: 5000,
    now: now + 10,
    load: async function () {
      loads += 1;
      return { peers: 3 };
    },
  });
  assert.deepEqual(first, { peers: 80 });
  assert.deepEqual(second, { peers: 80 });
  assert.deepEqual(other, { peers: 3 });
  assert.equal(loads, 2);
  runtimeCacheClear();
});

test("peer cache TTL is minutes-long and concurrent misses single-flight", async function () {
  assert.ok(SCORECARD_PEER_CACHE_TTL_MS >= 120000);
  assert.equal(SCORECARD_PEER_REVALIDATE_SECONDS, 180);
  assert.equal(SCORECARD_STATEMENT_TIMEOUT, "55s");
  runtimeCacheClear();
  let loads = 0;
  const key = "tenant|yb|peers";
  const first = runtimeCacheGetOrLoad(key, async function () {
    loads += 1;
    return { peers: 767 };
  }, 5000, 2_000_000);
  const second = runtimeCacheGetOrLoad(key, async function () {
    loads += 1;
    return { peers: 1 };
  }, 5000, 2_000_000);
  const got = await Promise.all([first, second]);
  assert.deepEqual(got[0], { peers: 767 });
  assert.deepEqual(got[1], { peers: 767 });
  assert.equal(loads, 1);
  runtimeCacheClear();
});
