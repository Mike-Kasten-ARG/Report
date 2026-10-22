import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { FILTERS_CACHE_TTL_MS, filtersCacheKey, loadFiltersCached } from "./filtersLoad";
import { runtimeCacheClear } from "./runtimeCache";
import { buildTenantScope } from "./tenant-scope";

function scopeFor(tag: string, codes: string[] | null, demo = false) {
  return buildTenantScope({
    tenants: [{ id: tag + "-id", tag: tag, name: tag.toUpperCase() }],
    salesmanByTenant: { [tag]: codes },
    demo: demo,
    mode: "single",
  });
}

const window = { startDate: null as string | null, endDate: null as string | null };

test("filters cache key includes tenant, salesman lock, dates, demo, and exclusions; never collapses different scopes", function () {
  const master = filtersCacheKey(scopeFor("ws", null), window);
  const salesman = filtersCacheKey(scopeFor("ws", ["CT"]), window);
  const otherRep = filtersCacheKey(scopeFor("ws", ["H"]), window);
  const otherTenant = filtersCacheKey(scopeFor("cpg", null), window);
  const demo = filtersCacheKey(scopeFor("ws", null, true), window);
  const year = filtersCacheKey(scopeFor("ws", null), { startDate: "2026-01-01", endDate: "2026-10-19" });
  const excluded = filtersCacheKey(scopeFor("ws", null), window, [
    { id: "x", tag: "ws", name: "WS", productId: "crm", productLabel: "CRM" },
  ]);
  assert.notEqual(master, salesman);
  assert.notEqual(salesman, otherRep);
  assert.notEqual(master, otherTenant);
  assert.notEqual(master, demo);
  assert.notEqual(master, year);
  assert.notEqual(master, excluded);
  assert.equal(master, filtersCacheKey(scopeFor("ws", null), window));
  assert.match(master, /filters/);
  assert.match(master, /ws/);
  assert.ok(FILTERS_CACHE_TTL_MS >= 5 * 60 * 1000);
  assert.ok(FILTERS_CACHE_TTL_MS <= 15 * 60 * 1000);
});

test("loadFiltersCached does not share a rep's filter lists across salesman locks", async function () {
  runtimeCacheClear();
  const prev = process.env.NODE_TEST_CONTEXT;
  delete process.env.NODE_TEST_CONTEXT;
  let loads = 0;
  async function load(tag: string) {
    loads += 1;
    return { salesmen: [tag], n: loads };
  }
  try {
    const a = await loadFiltersCached(scopeFor("ws", ["CT"]), window, function () {
      return load("CT");
    });
    const b = await loadFiltersCached(scopeFor("ws", ["CT"]), window, function () {
      return load("CT-again");
    });
    const c = await loadFiltersCached(scopeFor("ws", ["H"]), window, function () {
      return load("H");
    });
    const d = await loadFiltersCached(scopeFor("ws", null), window, function () {
      return load("*");
    });
    assert.deepEqual(a.salesmen, ["CT"]);
    assert.deepEqual(b.salesmen, ["CT"]);
    assert.deepEqual(c.salesmen, ["H"]);
    assert.deepEqual(d.salesmen, ["*"]);
    assert.equal(loads, 3);
  } finally {
    if (prev == null) delete process.env.NODE_TEST_CONTEXT;
    else process.env.NODE_TEST_CONTEXT = prev;
    runtimeCacheClear();
  }
});

test("filters route caches after salesman scope is applied and skips cache in tests", function () {
  const src = readFileSync("app/api/filters/route.ts", "utf8");
  assert.match(src, /loadFiltersCached/);
  assert.match(src, /nteScopeFrag\("h", scope\)/);
  assert.match(src, /buildSalesmanFilterOptions/);
  assert.equal(src.indexOf("SET LOCAL statement_timeout"), -1);
});
