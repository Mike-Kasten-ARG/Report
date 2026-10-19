import test from "node:test";
import assert from "node:assert/strict";
import { isAuthRedirectError, LOGIN_FAILED_MESSAGE } from "./loginFailure";

test("generic login failure message is stable and does not name internals", function () {
  assert.equal(LOGIN_FAILED_MESSAGE, "Sign in failed. Check your username and password.");
  assert.doesNotMatch(LOGIN_FAILED_MESSAGE, /public\.users/);
  assert.doesNotMatch(LOGIN_FAILED_MESSAGE, /row\(s\)/);
  assert.doesNotMatch(LOGIN_FAILED_MESSAGE, /crypt/i);
});

test("NEXT_REDIRECT is an auth redirect, not a login failure", function () {
  assert.equal(isAuthRedirectError({ digest: "NEXT_REDIRECT;replace;/login/continue;307;" }), true);
  assert.equal(isAuthRedirectError({ digest: "NEXT_NOT_FOUND" }), false);
  assert.equal(isAuthRedirectError(new Error("network down")), false);
  assert.equal(isAuthRedirectError(null), false);
});
