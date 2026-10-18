import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DEMO_COOKIE, DEMO_STORAGE_KEY, parseDemoFlag } from "./persist";

test("demo preference cookie name is app-owned, not NTE", function () {
  assert.equal(DEMO_COOKIE, "mcubed-demo-mode");
  assert.equal(DEMO_STORAGE_KEY, "mcubed-demo-mode");
  assert.equal(parseDemoFlag("1"), true);
  assert.equal(parseDemoFlag("true"), true);
  assert.equal(parseDemoFlag("on"), true);
  assert.equal(parseDemoFlag("0"), false);
  assert.equal(parseDemoFlag("false"), false);
  assert.equal(parseDemoFlag(""), false);
  assert.equal(parseDemoFlag(null), false);
});

test("persistDemoMode writes 0 on off and never deletes the cookie", function () {
  const src = readFileSync(join(process.cwd(), "app/lib/demo/persist.ts"), "utf8");
  const persistFn = src.slice(
    src.indexOf("export function persistDemoMode"),
    src.indexOf("export function readStoredDemoMode")
  );
  assert.match(persistFn, /enabled \? "1" : "0"/);
  assert.match(persistFn, /Max-Age=/);
  assert.doesNotMatch(persistFn, /Max-Age=0/);
  assert.doesNotMatch(persistFn, /document\.cookie\s*=\s*DEMO_COOKIE\s*\+\s*"=;"/);
  assert.match(src, /readCookieDemoMode/);
  assert.match(src, /readClientDemoMode/);
  assert.match(src, /readRawClientDemoValue/);
  assert.match(src, /export function clearStoredDemoMode/);
});
