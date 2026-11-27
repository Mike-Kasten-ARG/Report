import test from "node:test";
import assert from "node:assert/strict";
import {
  isoDateInTimeZone,
  monthStartIso,
  normalizeServiceTimezone,
  parseServiceIsoDate,
} from "./calendar";

test("isoDateInTimeZone uses the tenant zone, not UTC", function () {
  const lateUtc = new Date("2026-11-28T03:30:00.000Z");
  assert.equal(isoDateInTimeZone(lateUtc, "America/New_York"), "2026-11-27");
  assert.equal(isoDateInTimeZone(lateUtc, "UTC"), "2026-11-28");
  assert.equal(monthStartIso("2026-11-27"), "2026-11-01");
  assert.equal(parseServiceIsoDate("2026-11-27"), "2026-11-27");
  assert.equal(parseServiceIsoDate("11/27/2026"), null);
  assert.equal(normalizeServiceTimezone("Not/AZone"), "America/New_York");
});
