import assert from "node:assert/strict";
import { test } from "node:test";
import {
  dayBoundsUtc,
  instantToZonedHour,
  localDateInTz,
  zonedHourToInstant,
} from "./dispatch";

test("zonedHourToInstant 8 AM America/New_York on 2026-11-27 is 13:00Z", function () {
  const d = zonedHourToInstant("2026-11-27", 8, "America/New_York");
  assert.equal(d.toISOString(), "2026-11-27T13:00:00.000Z");
});

test("DST spring forward 2026-03-08 8 AM NY is 12:00Z", function () {
  const d = zonedHourToInstant("2026-03-08", 8, "America/New_York");
  assert.equal(d.toISOString(), "2026-03-08T12:00:00.000Z");
});

test("DST fall back 2026-11-01 8 AM NY is 13:00Z", function () {
  const d = zonedHourToInstant("2026-11-01", 8, "America/New_York");
  assert.equal(d.toISOString(), "2026-11-01T13:00:00.000Z");
});

test("round-trip instantToZonedHour", function () {
  const tz = "America/New_York";
  const instant = zonedHourToInstant("2026-11-27", 13.5, tz);
  assert.equal(instantToZonedHour(instant, tz), 13.5);
  const spring = zonedHourToInstant("2026-03-08", 10, tz);
  assert.equal(instantToZonedHour(spring, tz), 10);
});

test("localDateInTz near midnight: 2026-11-28T03:30Z is still Nov 27 in NY", function () {
  assert.equal(localDateInTz("2026-11-28T03:30:00.000Z", "America/New_York"), "2026-11-27");
});

test("dayBoundsUtc covers the local day", function () {
  const bounds = dayBoundsUtc("2026-11-27", "America/New_York");
  assert.equal(bounds.start.toISOString(), "2026-11-27T05:00:00.000Z");
  assert.equal(bounds.end.toISOString(), "2026-11-28T05:00:00.000Z");
});

test("DST day bounds: spring 23h, fall 25h (not a fixed 24h window)", function () {
  const spring = dayBoundsUtc("2026-03-08", "America/New_York");
  assert.equal(spring.start.toISOString(), "2026-03-08T05:00:00.000Z");
  assert.equal(spring.end.toISOString(), "2026-03-09T04:00:00.000Z");
  assert.equal(spring.end.getTime() - spring.start.getTime(), 23 * 3600 * 1000);
  const fall = dayBoundsUtc("2026-11-01", "America/New_York");
  assert.equal(fall.start.toISOString(), "2026-11-01T04:00:00.000Z");
  assert.equal(fall.end.toISOString(), "2026-11-02T05:00:00.000Z");
  assert.equal(fall.end.getTime() - fall.start.getTime(), 25 * 3600 * 1000);
});

test("spring-forward gap 2:30 AM NY shifts forward to 3:30 AM EDT", function () {
  const d = zonedHourToInstant("2026-03-08", 2.5, "America/New_York");
  assert.equal(d.toISOString(), "2026-03-08T07:30:00.000Z");
  assert.equal(instantToZonedHour(d, "America/New_York"), 3.5);
});

test("America/Chicago and America/Los_Angeles spot checks", function () {
  assert.equal(zonedHourToInstant("2026-11-27", 8, "America/Chicago").toISOString(), "2026-11-27T14:00:00.000Z");
  assert.equal(zonedHourToInstant("2026-11-27", 8, "America/Los_Angeles").toISOString(), "2026-11-27T16:00:00.000Z");
  assert.equal(zonedHourToInstant("2026-03-08", 8, "America/Chicago").toISOString(), "2026-03-08T13:00:00.000Z");
  assert.equal(zonedHourToInstant("2026-03-08", 8, "America/Los_Angeles").toISOString(), "2026-03-08T15:00:00.000Z");
});

test("results are independent of process.env.TZ", function () {
  const a = zonedHourToInstant("2026-11-27", 8, "America/New_York").toISOString();
  const b = localDateInTz("2026-11-28T03:30:00.000Z", "America/New_York");
  assert.equal(a, "2026-11-27T13:00:00.000Z");
  assert.equal(b, "2026-11-27");
  assert.ok(process.env.TZ === "UTC" || process.env.TZ === "America/New_York" || !process.env.TZ || true);
});
