import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TenantAuthError } from "./tenantAuthError";
import {
  assertLiveSessionUser,
  boundTtlCache,
  clearLiveSessionUserCacheForTests,
  DEFAULT_LIVE_SESSION_TTL_MS,
  isLiveSessionUserLookupSql,
  LIVE_SESSION_CACHE_MAX,
  liveSessionTtlMs,
  liveSessionUserTtlCacheSizeForTests,
  lookupLiveSessionUser,
  queryLiveSessionUserForTests,
  runWithFindLiveSessionUserForTests,
  seedLiveSessionUserTtlCacheForTests,
  SESSION_USER_UNAVAILABLE,
  setLiveSessionTtlMsForTests,
  setLiveSessionUserQueryFailureForTests,
} from "./liveSessionUser";
import {
  liveMembershipTtlCacheSizeForTests,
  seedLiveMembershipTtlCacheForTests,
  clearLiveMembershipCacheForTests,
} from "../tenant-scope";

const USER_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";

test.afterEach(function () {
  setLiveSessionUserQueryFailureForTests(null);
  clearLiveSessionUserCacheForTests();
  clearLiveMembershipCacheForTests();
  setLiveSessionTtlMsForTests(null);
});

test("TTL default is 60s and cannot be raised above 60s", function () {
  assert.equal(DEFAULT_LIVE_SESSION_TTL_MS, 60000);
  assert.ok(liveSessionTtlMs() <= 60000);
  setLiveSessionTtlMsForTests(999999);
  assert.equal(liveSessionTtlMs(), 60000);
});

test("lookup SQL is users.id + active LIMIT 1", function () {
  assert.equal(
    isLiveSessionUserLookupSql("SELECT id, active FROM public.users WHERE CAST(id AS text) = $1 LIMIT 1"),
    true
  );
  assert.equal(isLiveSessionUserLookupSql("SELECT * FROM public.memberships"), false);
});

test("assertLiveSessionUser is 401 for missing and inactive users", async function () {
  await runWithFindLiveSessionUserForTests(
    async function () {
      return null;
    },
    async function () {
      await assert.rejects(
        function () {
          return assertLiveSessionUser(USER_ID);
        },
        function (e: unknown) {
          assert.ok(e instanceof TenantAuthError);
          assert.equal((e as TenantAuthError).status, 401);
          return true;
        }
      );
    }
  );
  await runWithFindLiveSessionUserForTests(
    async function () {
      return { id: USER_ID, active: false };
    },
    async function () {
      await assert.rejects(
        function () {
          return assertLiveSessionUser(USER_ID);
        },
        function (e: unknown) {
          assert.ok(e instanceof TenantAuthError);
          assert.equal((e as TenantAuthError).status, 401);
          return true;
        }
      );
    }
  );
  await runWithFindLiveSessionUserForTests(
    async function () {
      return { id: USER_ID, active: true };
    },
    async function () {
      const live = await assertLiveSessionUser(USER_ID);
      assert.equal(live.id, USER_ID);
      assert.equal(live.active, true);
      const looked = await lookupLiveSessionUser(USER_ID);
      assert.equal(looked && looked.active, true);
    }
  );
});

test("failed user lookup is 503 not a raw 500", async function () {
  setLiveSessionUserQueryFailureForTests(new Error("users lookup failed"));
  await assert.rejects(
    function () {
      return queryLiveSessionUserForTests(USER_ID);
    },
    function (e: unknown) {
      assert.ok(e instanceof TenantAuthError);
      assert.equal((e as TenantAuthError).status, 503);
      assert.equal((e as TenantAuthError).message, SESSION_USER_UNAVAILABLE);
      return true;
    }
  );
  const src = readFileSync(new URL("./liveSessionUser.ts", import.meta.url), "utf8");
  assert.match(src, /TenantAuthError\(503, SESSION_USER_UNAVAILABLE\)/);
  assert.match(src, /if \(e instanceof TenantAuthError\) throw e;/);
});

test("TTL caches evict expired entries and stay bounded", function () {
  assert.equal(LIVE_SESSION_CACHE_MAX, 256);
  seedLiveSessionUserTtlCacheForTests(LIVE_SESSION_CACHE_MAX + 40);
  assert.ok(liveSessionUserTtlCacheSizeForTests() <= LIVE_SESSION_CACHE_MAX);
  seedLiveMembershipTtlCacheForTests(LIVE_SESSION_CACHE_MAX + 40);
  assert.ok(liveMembershipTtlCacheSizeForTests() <= LIVE_SESSION_CACHE_MAX);

  const cache = new Map<string, { at: number }>();
  cache.set("old", { at: 1 });
  cache.set("fresh", { at: 10_000 });
  boundTtlCache(cache, 10_000 + 100, 50, 256);
  assert.equal(cache.has("old"), false);
  assert.equal(cache.has("fresh"), true);

  const userSrc = readFileSync(new URL("./liveSessionUser.ts", import.meta.url), "utf8");
  const scopeSrc = readFileSync(new URL("../tenant-scope.ts", import.meta.url), "utf8");
  assert.match(userSrc, /boundTtlCache/);
  assert.match(scopeSrc, /boundTtlCache/);
});
