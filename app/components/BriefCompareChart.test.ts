import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

test("span-vs-prior legend uses the same theme series colors as the bars", function () {
  const src = readFileSync(join(process.cwd(), "app/components/BriefCompareChart.tsx"), "utf8");
  assert.match(src, /useChartTheme/);
  assert.match(src, /chart\.palette\[0\]/);
  assert.match(src, /chart\.palette\[1\]/);
  assert.match(src, /payload=\{\[/);
  assert.match(src, /fill=\{thisColor\}/);
  assert.match(src, /fill=\{priorColor\}/);
  assert.doesNotMatch(src, /fill="#c2185b"/);
  assert.doesNotMatch(src, /fill="#6d2b78"/);
});
