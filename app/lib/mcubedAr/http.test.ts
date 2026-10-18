import test from "node:test";
import assert from "node:assert/strict";
import { ArHttpError } from "./errors";
import { arErrorResponse, idFromParams } from "./http";

test("unknown errors become 500 with a generic message", async function () {
  const logged: unknown[] = [];
  const original = console.error;
  console.error = function () {
    logged.push(Array.prototype.slice.call(arguments));
  };
  try {
    const res = arErrorResponse(new Error("secret boom"));
    assert.equal(res.status, 500);
    const body = await res.json();
    assert.deepEqual(body, { error: "Request failed" });
    assert.ok(logged.length >= 1);
  } finally {
    console.error = original;
  }
});

test("malformed uuid is 404", async function () {
  assert.throws(
    function () {
      idFromParams({ id: "not-a-uuid" });
    },
    function (err: unknown) {
      assert.ok(err instanceof ArHttpError);
      assert.equal(err.status, 404);
      return true;
    }
  );
  const res = arErrorResponse({ code: "22P02", message: "invalid input syntax for type uuid" });
  assert.equal(res.status, 404);
  const body = await res.json();
  assert.deepEqual(body, { error: "Not found" });
});
