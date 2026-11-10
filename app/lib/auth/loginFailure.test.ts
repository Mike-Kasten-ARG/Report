import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isAuthRedirectError, loginFormError, LOGIN_FAILED_MESSAGE } from "./loginFailure";

function read(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

test("generic login failure message is stable and does not name internals", function () {
  assert.equal(LOGIN_FAILED_MESSAGE, "Sign in failed. Check your username and password.");
  assert.doesNotMatch(LOGIN_FAILED_MESSAGE, /public\.users/);
  assert.doesNotMatch(LOGIN_FAILED_MESSAGE, /row\(s\)/);
  assert.doesNotMatch(LOGIN_FAILED_MESSAGE, /crypt/i);
  assert.doesNotMatch(LOGIN_FAILED_MESSAGE, /No user named/);
});

test("NEXT_REDIRECT is an auth redirect, not a login failure", function () {
  assert.equal(isAuthRedirectError({ digest: "NEXT_REDIRECT;replace;/login/continue;307;" }), true);
  assert.equal(isAuthRedirectError({ message: "NEXT_REDIRECT" }), true);
  assert.equal(isAuthRedirectError({ digest: "NEXT_NOT_FOUND" }), false);
  assert.equal(isAuthRedirectError(new Error("network down")), false);
  assert.equal(isAuthRedirectError(null), false);
});

test("successful login redirect is not a client failure", function () {
  assert.equal(loginFormError(undefined), "");
  assert.equal(loginFormError(null), "");
  assert.equal(loginFormError({ ok: true, error: "" }), "");
});

test("a real failed login still shows the generic Sign in failed message", function () {
  assert.equal(loginFormError({ ok: false, error: LOGIN_FAILED_MESSAGE }), LOGIN_FAILED_MESSAGE);
  assert.equal(loginFormError({ ok: false }), LOGIN_FAILED_MESSAGE);
  assert.doesNotMatch(loginFormError({ ok: false, error: "not_found" }), /No user named/);
  assert.doesNotMatch(loginFormError({ ok: false, error: "not_found" }), /row\(s\)/);
});

test("login form rethrows NEXT_REDIRECT and does not treat a missing result as failure", function () {
  const page = read("app/login/page.tsx");
  const actions = read("app/login/actions.ts");
  assert.match(page, /loginFormError/);
  assert.match(page, /LOGIN_FAILED_MESSAGE/);
  assert.match(page, /isAuthRedirectError/);
  assert.match(page, /if \(isAuthRedirectError\(err\)\) throw err/);
  assert.doesNotMatch(page, /if \(!result \|\| !result\.ok\)/);
  assert.doesNotMatch(page, /No user named/);
  assert.doesNotMatch(page, /row\(s\)/);
  assert.match(actions, /isAuthRedirectError/);
  assert.match(actions, /if \(isAuthRedirectError\(err\)\) throw err/);
});
