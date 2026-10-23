import test from "node:test";
import assert from "node:assert/strict";
import { TenantAuthError } from "./tenantAuthError";
import {
  assertLiveSessionUser,
  clearLiveSessionUserCacheForTests,
  DEFAULT_LIVE_SESSION_TTL_MS,
  isLiveSessionUserLookupSql,
  liveSessionTtlMs,
  lookupLiveSessionUser,
  runWithFindLiveSessionUserForTests,
  setLiveSessionTtlMsForTests,
} from "./liveSessionUser";

const USER_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";

test.afterEach(function () {
  clearLiveSessionUserCacheForTests();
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
