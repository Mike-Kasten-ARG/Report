import assert from "node:assert/strict";
import { test } from "node:test";
import {
  parseNteTextDate,
  textDateWindowHits,
  textDateWindowLikeSets,
  textDateWindowYears,
} from "./sqlTextDateWindow";

const START = "2024-01-01";
const END = "2026-10-19";

const IN_WINDOW = [
  "03/15/2026",
  "3/15/2026",
  "03/15/2024",
  "2026-03-15",
  "2026/03/15",
  "20260315",
  "20240101",
  "03/15/26",
  "3/15/26",
  "01/05/24",
  "03-15-2026",
  "2026-03-15 12:00:00",
  "2026-03-15T00:00:00",
  " 03/15/2026",
  "03/15/2026 extra",
  "10/19/2026",
  "01/01/2024",
];

const OUT_WINDOW = [
  "03/15/2023",
  "2023-03-15",
  "20230315",
  "01/01/2027",
  "12/31/2023",
  "03/15/23",
  "n/a",
  "",
  null,
  "12/24/2023",
];

test("text date window years are inclusive of the ISO bounds", function () {
  assert.deepEqual(textDateWindowYears(START, END), [2024, 2025, 2026]);
  assert.deepEqual(textDateWindowYears("2026-01-01", "2026-10-19"), [2026]);
  assert.deepEqual(textDateWindowYears(null, null), []);
});

test("prefix likes are sargable YYYY% forms with no leading wildcard", function () {
  const likes = textDateWindowLikeSets(START, END);
  assert.deepEqual(likes.prefix, ["2024%", "2025%", "2026%"]);
  for (let i = 0; i < likes.prefix.length; i++) {
    assert.equal(likes.prefix[i].startsWith("%"), false, likes.prefix[i]);
    assert.equal(likes.prefix[i].endsWith("%"), true);
  }
  assert.ok(likes.contains.indexOf("%2024%") >= 0);
  assert.ok(likes.contains.indexOf("%/24%") >= 0);
  assert.ok(likes.contains.indexOf("%/26%") >= 0);
});

test("text likes never drop a paid_date the parser would keep in the window", function () {
  const samples = IN_WINDOW.concat(OUT_WINDOW as string[]);
  for (let i = 0; i < samples.length; i++) {
    const raw = samples[i];
    const parsed = parseNteTextDate(raw);
    const inWindow = parsed != null && parsed >= START && parsed <= END;
    if (inWindow) {
      assert.equal(textDateWindowHits(raw, START, END), true, String(raw) + " → " + parsed);
    }
  }
  assert.equal(parseNteTextDate("03/15/2026"), "2026-03-15");
  assert.equal(parseNteTextDate("20260315"), "2026-03-15");
  assert.equal(parseNteTextDate("03/15/26"), "2026-03-15");
  assert.equal(parseNteTextDate("12/24/2023"), "2023-12-24");
  assert.equal(textDateWindowHits("12/24/2023", START, END), true, "day-24 false positive is an allowed superset");
  assert.equal(parseNteTextDate("12/24/2023") >= START, false);
});
