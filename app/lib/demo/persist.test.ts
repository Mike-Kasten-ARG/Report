import test from "node:test";
import assert from "node:assert/strict";
import { DEMO_COOKIE, DEMO_STORAGE_KEY, parseDemoFlag } from "./persist";

test("demo preference cookie name is app-owned, not NTE", function () {
  assert.equal(DEMO_COOKIE, "mcubed-demo-mode");
  assert.equal(DEMO_STORAGE_KEY, "mcubed-demo-mode");
  assert.equal(parseDemoFlag("1"), true);
  assert.equal(parseDemoFlag("true"), true);
  assert.equal(parseDemoFlag("on"), true);
  assert.equal(parseDemoFlag("0"), false);
  assert.equal(parseDemoFlag(""), false);
  assert.equal(parseDemoFlag(null), false);
});
