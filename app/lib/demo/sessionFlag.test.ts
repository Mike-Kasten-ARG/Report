import test from "node:test";
import assert from "node:assert/strict";
import { parseDemoFlag } from "./persist";
import {
  demoCookieStoreValue,
  demoFlagFromUpdatePayload,
  resolveClientDemoMode,
  resolveMasterDemoMode,
} from "./sessionFlag";

test("parseDemoFlag treats false/0/false-string as off (not !!)", function () {
  assert.equal(parseDemoFlag(false), false);
  assert.equal(parseDemoFlag("false"), false);
  assert.equal(parseDemoFlag("0"), false);
  assert.equal(parseDemoFlag(0), false);
  assert.equal(parseDemoFlag(true), true);
  assert.equal(parseDemoFlag("1"), true);
  assert.equal(!!"false", true);
});

test("demoFlagFromUpdatePayload reads top-level, data, and user shapes", function () {
  assert.equal(demoFlagFromUpdatePayload({ demoMode: false }), false);
  assert.equal(demoFlagFromUpdatePayload({ demoMode: true }), true);
  assert.equal(demoFlagFromUpdatePayload({ data: { demoMode: false } }), false);
  assert.equal(demoFlagFromUpdatePayload({ data: { demoMode: "0" } }), false);
  assert.equal(demoFlagFromUpdatePayload({ user: { demoMode: false } }), false);
  assert.equal(demoFlagFromUpdatePayload({ user: { demoMode: true } }), true);
  assert.equal(demoFlagFromUpdatePayload({ tenantId: "t1" }), undefined);
  assert.equal(demoFlagFromUpdatePayload(null), undefined);
});

test("update false wins over a leftover ON cookie (POST then GET must stay off)", function () {
  const updated = resolveMasterDemoMode({
    isMaster: true,
    tokenDemoMode: true,
    trigger: "update",
    session: { demoMode: false },
    cookieValue: "1",
  });
  assert.equal(updated.demoMode, false);
  assert.equal(updated.shouldWriteCookie, true);
  assert.equal(demoCookieStoreValue(updated.demoMode), "0");

  const nextGet = resolveMasterDemoMode({
    isMaster: true,
    tokenDemoMode: true,
    cookieValue: "0",
  });
  assert.equal(nextGet.demoMode, false);
  assert.equal(nextGet.shouldWriteCookie, false);
});

test("GET prefers cookie 0 over stale JWT true (Auth.js POST body vs cookie)", function () {
  const got = resolveMasterDemoMode({
    isMaster: true,
    tokenDemoMode: true,
    cookieValue: "0",
  });
  assert.equal(got.demoMode, false);
});

test("GET prefers cookie 1 over stale JWT false so ON still persists", function () {
  const got = resolveMasterDemoMode({
    isMaster: true,
    tokenDemoMode: false,
    cookieValue: "1",
  });
  assert.equal(got.demoMode, true);
});

test("missing cookie falls back to JWT; non-master is always off", function () {
  assert.equal(
    resolveMasterDemoMode({ isMaster: true, tokenDemoMode: true, cookieValue: "" }).demoMode,
    true
  );
  assert.equal(
    resolveMasterDemoMode({
      isMaster: false,
      tokenDemoMode: true,
      cookieValue: "1",
      trigger: "update",
      session: { demoMode: true },
    }).demoMode,
    false
  );
});

test("client Demo Mode keeps cookie 1 after session hydrates false", function () {
  assert.equal(
    resolveClientDemoMode({ isMaster: true, sessionDemoMode: false, cookieValue: "1" }),
    true
  );
  assert.equal(
    resolveClientDemoMode({ isMaster: true, sessionDemoMode: true, cookieValue: "0" }),
    false
  );
  assert.equal(
    resolveClientDemoMode({ isMaster: true, sessionDemoMode: false, hint: true }),
    true
  );
  assert.equal(resolveClientDemoMode({ isMaster: false, sessionDemoMode: true, cookieValue: "1" }), false);
  assert.equal(resolveClientDemoMode({ isMaster: false, pending: true, hint: true }), true);
});

test("nested update payload false is not ignored", function () {
  assert.equal(
    resolveMasterDemoMode({
      isMaster: true,
      tokenDemoMode: true,
      trigger: "update",
      session: { data: { demoMode: false } },
      cookieValue: "1",
    }).demoMode,
    false
  );
  assert.equal(
    resolveMasterDemoMode({
      isMaster: true,
      tokenDemoMode: true,
      trigger: "update",
      session: { user: { demoMode: false } },
      cookieValue: "1",
    }).demoMode,
    false
  );
});
