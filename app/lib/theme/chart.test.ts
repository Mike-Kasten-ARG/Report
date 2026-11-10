import test from "node:test";
import assert from "node:assert/strict";
import { fallbackChartTheme } from "./chart";

test("chart fallbacks keep readable ticks and grid on both appearances", function () {
  const dark = fallbackChartTheme("dark");
  const light = fallbackChartTheme("light");
  assert.equal(dark.tick.fontSize, 11);
  assert.equal(light.tick.fontSize, 11);
  assert.ok(dark.grid);
  assert.ok(light.grid);
  assert.notEqual(dark.tick.fill.toLowerCase(), light.tick.fill.toLowerCase());
  assert.ok(dark.palette.length >= 3);
  assert.ok(light.palette.length >= 3);
});
