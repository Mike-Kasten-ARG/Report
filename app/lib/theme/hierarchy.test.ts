import test from "node:test";
import assert from "node:assert/strict";
import {
  HIERARCHY_DEFAULTS,
  HIERARCHY_TOKEN_KEYS,
  hierarchyCssVar,
  hierarchyHexCssVar,
} from "./hierarchy";

test("hierarchy tokens are the locked Web Designer scan set", function () {
  assert.deepEqual(HIERARCHY_TOKEN_KEYS.slice(), [
    "kpi-primary",
    "kpi-secondary",
    "alert-critical",
    "forecast",
    "commentary",
    "drill",
  ]);
  for (let i = 0; i < HIERARCHY_TOKEN_KEYS.length; i++) {
    const key = HIERARCHY_TOKEN_KEYS[i];
    assert.equal(hierarchyCssVar(key), "--" + key);
    assert.equal(hierarchyHexCssVar(key), "--" + key + "-hex");
    assert.ok(HIERARCHY_DEFAULTS[key].hex.startsWith("#"));
    assert.match(HIERARCHY_DEFAULTS[key].channels, /^\d+ \d+ \d+$/);
  }
});

test("alert-critical is reserved red and forecast is not the same alarm ink", function () {
  assert.equal(HIERARCHY_DEFAULTS["alert-critical"].hex, "#f87171");
  assert.notEqual(HIERARCHY_DEFAULTS.forecast.hex, HIERARCHY_DEFAULTS["alert-critical"].hex);
  assert.notEqual(HIERARCHY_DEFAULTS.forecast.hex.toLowerCase(), "#1e90ff");
});
