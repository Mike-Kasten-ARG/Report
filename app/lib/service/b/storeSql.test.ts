import assert from "node:assert/strict";
import { test } from "node:test";
import { SERVICE_HREF } from "../routes";
import { assertServiceSqlBinds, sqlPlaceholders } from "./storeSql";

test("service route constants stay under /service", function () {
  assert.equal(SERVICE_HREF, "/service");
});

test("untyped leftover $n fails 42P18 before a statement would run", function () {
  assert.throws(
    function () {
      assertServiceSqlBinds("SELECT $1::uuid, $3::text", ["a", "b", "c"]);
    },
    function (err: unknown) {
      assert.match(String((err as Error).message), /parameter \$2/);
      return true;
    }
  );
});

test("typed sequential $n binds pass", function () {
  assertServiceSqlBinds("SELECT $1::uuid, $2::text", ["a", "b"]);
  assert.deepEqual(sqlPlaceholders("SELECT $1::uuid, $3::bigint, $2::text"), [1, 2, 3]);
});
