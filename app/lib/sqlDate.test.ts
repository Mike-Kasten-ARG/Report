import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { sqlBusinessDate, sqlDate } from "./sqlDate";

test("extract clocks use America/New_York; date-only strings do not shift", function () {
  const clock = sqlBusinessDate("h.loaded_at");
  assert.match(clock, /AT TIME ZONE 'America\/New_York'/);
  assert.match(clock, /::timestamptz/);
  assert.match(clock, /\[T \]\[0-9\]\{1,2\}:\[0-9\]\{2\}/);
  const day = sqlDate("h.po_date");
  assert.doesNotMatch(day, /America\/New_York/);
  assert.match(clock, /::timestamp::date/);
});

test("purchasing as-of uses the business date and cannot run past today", function () {
  const src = readFileSync(join(process.cwd(), "app/lib/purchasingLib.ts"), "utf8");
  assert.match(src, /sqlBusinessDate\(loadedCol\)/);
  assert.match(src, /capIsoToNyToday\(loaded\)/);
  assert.doesNotMatch(src, /sqlDate\(loadedCol\)/);
});
