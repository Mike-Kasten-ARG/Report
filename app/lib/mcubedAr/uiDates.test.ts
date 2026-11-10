import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { todayEt, MCUBED_AR_TZ } from "./dates";
import {
  defaultEtDateInput,
  formatEtDate,
  formatEtDateTime,
  isEtIsoDate,
  parseEtIsoDate,
  todayEtIso,
} from "./uiDates";

const here = dirname(fileURLToPath(import.meta.url));

test("todayEtIso is America/New_York calendar Y-M-D, not UTC", function () {
  assert.equal(MCUBED_AR_TZ, "America/New_York");
  assert.equal(todayEtIso(new Date("2026-10-18T16:00:00.000Z")), "2026-10-18");
  assert.equal(todayEtIso(new Date("2026-10-18T03:00:00.000Z")), "2026-10-17");
  assert.equal(todayEt(new Date("2026-10-18T16:00:00.000Z")), "2026-10-18");
  assert.equal(defaultEtDateInput(new Date("2026-10-18T16:00:00.000Z")), "2026-10-18");
});

test("ET ISO dates reject impossible calendar days", function () {
  assert.equal(parseEtIsoDate("2026-10-18"), "2026-10-18");
  assert.equal(isEtIsoDate("2026-10-18"), true);
  assert.equal(isEtIsoDate("2026-02-31"), false);
  assert.equal(isEtIsoDate("10/18/2026"), false);
  assert.equal(isEtIsoDate("2026-10-18T12:00:00Z"), false);
  assert.equal(parseEtIsoDate(""), null);
  assert.equal(formatEtDate("2026-10-18"), "Oct 18, 2026");
  assert.equal(formatEtDate(""), "—");
});

test("ledger createdAt ISO timestamps format in America/New_York", function () {
  assert.equal(formatEtDateTime("2026-10-18T14:05:00.000Z"), "Oct 18, 2026, 10:05 AM");
});

test("server dates.ts stays free of UI formatters", function () {
  const dates = readFileSync(join(here, "dates.ts"), "utf8");
  assert.doesNotMatch(dates, /format\/display/);
  assert.doesNotMatch(dates, /formatEtDate|todayEtIso|defaultEtDateInput|parseEtIsoDate/);
  assert.match(dates, /export function todayEt/);
});
