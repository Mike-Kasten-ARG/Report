import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

test("span-vs-prior uses main magenta fills in dark so the scheme remap applies", function () {
  const src = readFileSync(join(process.cwd(), "app/components/BriefCompareChart.tsx"), "utf8");
  const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");
  assert.match(src, /useChartTheme/);
  assert.match(src, /appearance === "light"/);
  assert.match(src, /#c2185b/);
  assert.match(src, /#6d2b78/);
  assert.match(src, /chart\.palette\[0\]/);
  assert.match(src, /chart\.palette\[1\]/);
  assert.match(src, /<Legend \/>/);
  assert.doesNotMatch(src, /type: "square"/);
  assert.match(src, /fill=\{thisColor\}/);
  assert.match(src, /fill=\{priorColor\}/);
  assert.doesNotMatch(src, /brief-compare-chart/);
  assert.doesNotMatch(css, /html\[data-theme="dark"\] \.brief-compare-chart/);
});
