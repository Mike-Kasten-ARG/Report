import assert from "node:assert/strict";
import { test } from "node:test";
import {
  barStripShowLabel,
  categoryAxisWidth,
  chartLabelMaxChars,
  clipChartLabel,
  xTickInterval,
} from "./density";

test("category axis width shrinks with the container and stays in bounds", function () {
  assert.equal(categoryAxisWidth(0), 168);
  assert.equal(categoryAxisWidth(200), 72);
  assert.equal(categoryAxisWidth(400), 128);
  assert.equal(categoryAxisWidth(900), 168);
  assert.equal(categoryAxisWidth(500, { min: 80, max: 120, fraction: 0.2 }), 100);
});

test("clipChartLabel keeps short names and ellipsizes to the width budget", function () {
  assert.equal(clipChartLabel("Lee", 16), "Lee");
  assert.equal(clipChartLabel("Nathan Weiss", 8), "Nathan …");
  assert.equal(clipChartLabel(null, 8), "");
  assert.ok(chartLabelMaxChars(148) >= 16);
  assert.ok(chartLabelMaxChars(72) < chartLabelMaxChars(168));
  assert.ok(clipChartLabel("A Very Long Salesman Name", chartLabelMaxChars(72)).length <= chartLabelMaxChars(72));
});

test("tick density drops labels as the container narrows", function () {
  assert.equal(xTickInterval(6, 480), 0);
  assert.ok(xTickInterval(36, 240) > 0);
  assert.equal(barStripShowLabel(0, 24, 200), true);
  assert.equal(barStripShowLabel(23, 24, 200), true);
  const shown = [];
  for (let i = 0; i < 24; i++) {
    if (barStripShowLabel(i, 24, 200)) shown.push(i);
  }
  assert.ok(shown.length < 24);
  assert.ok(shown.length >= 2);
});
