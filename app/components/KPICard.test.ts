import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

test("KPI values use responsive tabular-nums and do not clip", function () {
  const src = readFileSync(join(process.cwd(), "app/components/KPICard.tsx"), "utf8");
  assert.match(src, /tabular-nums/);
  assert.match(src, /whitespace-nowrap/);
  assert.match(src, /clamp\(/);
  assert.doesNotMatch(src, /overflow-hidden/);
  assert.match(src, /text-green-400/);
});
