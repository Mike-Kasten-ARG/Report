import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

test("status pills use AA contrast tones in light and dark", function () {
  const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "StatusChip.tsx"), "utf8");
  assert.doesNotMatch(src, /text-sky-200|text-amber-200|text-emerald-200/);
  assert.match(src, /text-emerald-950/);
  assert.match(src, /dark:text-emerald-100/);
  assert.match(src, /text-amber-950/);
  assert.match(src, /dark:text-amber-100/);
  assert.match(src, /text-sky-950/);
  assert.match(src, /dark:text-sky-100/);
});
