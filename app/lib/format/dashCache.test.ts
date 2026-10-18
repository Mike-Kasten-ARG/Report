import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BRIEF_CACHE_KIND,
  bindDashCacheSession,
  briefCacheKey,
  clearAllDashCache,
  dashCacheKey,
  dashCacheSessionStamp,
  readDashCache,
  writeDashCache,
} from "./dashCache";

function memory() {
  const map: Record<string, string> = {};
  const keys: string[] = [];
  return {
    getItem: function (key: string) {
      return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : null;
    },
    setItem: function (key: string, value: string) {
      if (!Object.prototype.hasOwnProperty.call(map, key)) keys.push(key);
      map[key] = value;
    },
    removeItem: function (key: string) {
      delete map[key];
      const idx = keys.indexOf(key);
      if (idx >= 0) keys.splice(idx, 1);
    },
    key: function (index: number) {
      return keys[index] || null;
    },
    get length() {
      return keys.length;
    },
  };
}

test("brief cache keys isolate demo overlay from live names", function () {
  assert.equal(briefCacheKey("?year=2026", false), "askmike.dash.v2:morning-brief:live:?year=2026");
  assert.equal(briefCacheKey("?year=2026", true), "askmike.dash.v2:morning-brief:demo:?year=2026");
  assert.notEqual(dashCacheKey("inv", "", true), dashCacheKey("inv", "", false));
});

test("read/write keeps payload and expires stale rows", function () {
  const store = memory();
  const now = new Date("2026-09-19T12:00:00.000Z");
  const key = briefCacheKey("?year=2026", false);
  const rec = writeDashCache(key, BRIEF_CACHE_KIND, "?year=2026", { ytd: 100 }, false, store, now);
  assert.ok(rec);
  const hit = readDashCache(key, 60 * 60 * 1000, store, now.getTime());
  assert.ok(hit);
  assert.equal((hit.data as { ytd: number }).ytd, 100);
  const stale = readDashCache(key, 1000, store, now.getTime() + 5000);
  assert.equal(stale, null);
});

test("session stamp change and sign-out wipe Brief and CRM cache rows", function () {
  const store = memory();
  const key = briefCacheKey("?year=2026", false);
  writeDashCache(key, BRIEF_CACHE_KIND, "?year=2026", { ytd: 100 }, false, store);
  bindDashCacheSession(dashCacheSessionStamp({ userId: "u1", tenantId: "t1", isMaster: false }), store);
  assert.ok(readDashCache(key, 60 * 60 * 1000, store));
  bindDashCacheSession(dashCacheSessionStamp({ userId: "u1", tenantId: "t2", isMaster: false }), store);
  assert.equal(readDashCache(key, 60 * 60 * 1000, store), null);
  writeDashCache(key, BRIEF_CACHE_KIND, "?year=2026", { ytd: 200 }, false, store);
  clearAllDashCache(store);
  assert.equal(readDashCache(key, 60 * 60 * 1000, store), null);
});
