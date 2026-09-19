import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BRIEF_CACHE_KIND,
  briefCacheKey,
  dashCacheKey,
  readDashCache,
  writeDashCache,
} from "./dashCache";

function memory() {
  const map: Record<string, string> = {};
  return {
    getItem: function (key: string) {
      return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : null;
    },
    setItem: function (key: string, value: string) {
      map[key] = value;
    },
    removeItem: function (key: string) {
      delete map[key];
    },
  };
}

test("brief cache keys isolate demo overlay from live names", function () {
  assert.equal(briefCacheKey("?year=2026", false), "askmike.dash.v1:morning-brief:live:?year=2026");
  assert.equal(briefCacheKey("?year=2026", true), "askmike.dash.v1:morning-brief:demo:?year=2026");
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
