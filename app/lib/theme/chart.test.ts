import test from "node:test";
import assert from "node:assert/strict";
import { LIGHT_CHART_GRID_HEX, LIGHT_THEME_TOKENS, contrastRatio } from "./appearance";
import { fallbackChartTheme } from "./chart";

test("chart fallbacks keep readable ticks and grid on both appearances", function () {
  const dark = fallbackChartTheme("dark");
  const light = fallbackChartTheme("light");
  assert.equal(dark.tick.fontSize, 11);
  assert.equal(light.tick.fontSize, 11);
  assert.ok(dark.grid);
  assert.ok(light.grid);
  assert.equal(light.grid.toLowerCase(), LIGHT_CHART_GRID_HEX.toLowerCase());
  assert.ok(contrastRatio(light.grid, LIGHT_THEME_TOKENS.card) >= 3);
  assert.ok(contrastRatio("#8ea0b5", LIGHT_THEME_TOKENS.card) < 3);
  assert.notEqual(dark.tick.fill.toLowerCase(), light.tick.fill.toLowerCase());
  assert.ok(dark.palette.length >= 3);
  assert.ok(light.palette.length >= 3);
});
