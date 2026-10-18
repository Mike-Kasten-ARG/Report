import assert from "node:assert/strict";
import { test } from "node:test";
import { dashCacheKey } from "./dashCache";
import {
  CRM_ACCOUNTS_CACHE_KIND,
  CRM_ACTIVITY_CACHE_KIND,
  CRM_CONTACTS_CACHE_KIND,
  CRM_QUOTES_CACHE_KIND,
  CRM_TODAY_CACHE_KIND,
  MIKES_360_CACHE_KIND,
  listCacheKey,
  listCacheSuffix,
  readListCache,
  writeListCache,
} from "./listCache";

function memoryStore() {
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

test("list cache suffixes and Demo keys stay isolated", function () {
  assert.equal(listCacheSuffix(["acme", 1, true, null]), "acme|1|1|");
  const live = listCacheKey(CRM_ACCOUNTS_CACHE_KIND, "q=acme", false);
  const demo = listCacheKey(CRM_ACCOUNTS_CACHE_KIND, "q=acme", true);
  assert.equal(live, dashCacheKey(CRM_ACCOUNTS_CACHE_KIND, "q=acme", false));
  assert.notEqual(live, demo);
  assert.ok(live.indexOf(":live:") >= 0);
  assert.ok(demo.indexOf(":demo:") >= 0);
  assert.ok(CRM_CONTACTS_CACHE_KIND);
  assert.ok(CRM_TODAY_CACHE_KIND);
  assert.ok(CRM_ACTIVITY_CACHE_KIND);
  assert.ok(CRM_QUOTES_CACHE_KIND);
  assert.ok(MIKES_360_CACHE_KIND);
  assert.notEqual(MIKES_360_CACHE_KIND, "mikes-360");
  assert.match(MIKES_360_CACHE_KIND, /^mikes-360-v2$/);
});

test("list cache round-trips the last CRM page without leaking Demo", function () {
  const store = memoryStore();
  const payload = { accounts: [{ name: "Acme Electric" }], truncated: true };
  writeListCache(CRM_ACCOUNTS_CACHE_KIND, "q=", payload, false, store);
  const hit = readListCache<typeof payload>(CRM_ACCOUNTS_CACHE_KIND, "q=", false, store);
  assert.ok(hit);
  assert.equal(hit.data.accounts[0].name, "Acme Electric");
  assert.ok(hit.cachedAt);
  assert.equal(readListCache(CRM_ACCOUNTS_CACHE_KIND, "q=", true, store), null);
});
