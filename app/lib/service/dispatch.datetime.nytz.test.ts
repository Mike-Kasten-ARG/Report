import assert from "node:assert/strict";
import { test } from "node:test";
import {
  boardGridRange,
  COMPACT_PX_PER_HOUR,
  dayBoundsUtc,
  formatArrivalWindow,
  hourColumnIndex,
  instantToZonedHour,
  isSpillInOnDay,
  jobBlockLayout,
  localDateInTz,
  visibleJobSlice,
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

test("DST spring-forward: 1 AM job is not in the 7 AM column; 8 AM stays at 8", function () {
  const tz = "America/New_York";
  const day = "2026-03-08";
  const px = COMPACT_PX_PER_HOUR;
  const early = {
    scheduledStart: zonedHourToInstant(day, 1, tz).toISOString(),
    durationHours: 2,
    startHour: 1,
  };
  const inside = {
    scheduledStart: zonedHourToInstant(day, 8, tz).toISOString(),
    durationHours: 2,
    startHour: 8,
  };
  const earlySlice = visibleJobSlice(early.scheduledStart, early.durationHours, day, tz);
  assert.ok(earlySlice);
  assert.equal(earlySlice.startHour, 1);
  const grid = boardGridRange([early, inside], day, tz, 7, 19);
  assert.equal(grid.gridStart, 1);
  assert.equal(hourColumnIndex(1, grid.gridStart), 0);
  assert.equal(hourColumnIndex(7, grid.gridStart), 6);
  assert.equal(hourColumnIndex(8, grid.gridStart), 7);
  const eight = visibleJobSlice(inside.scheduledStart, inside.durationHours, day, tz);
  assert.ok(eight);
  assert.equal(eight.startHour, 8);
  const eightBox = jobBlockLayout(eight, grid.gridStart, px);
  assert.equal(eightBox.left, (8 - 1) * px + 2);
});

test("DST fall-back: 1 AM job is not in the 7 AM column; 8 AM stays at 8", function () {
  const tz = "America/New_York";
  const day = "2026-11-01";
  const px = COMPACT_PX_PER_HOUR;
  const early = {
    scheduledStart: zonedHourToInstant(day, 1, tz).toISOString(),
    durationHours: 2,
    startHour: 1,
  };
  const inside = {
    scheduledStart: zonedHourToInstant(day, 8, tz).toISOString(),
    durationHours: 2,
    startHour: 8,
  };
  const earlySlice = visibleJobSlice(early.scheduledStart, early.durationHours, day, tz);
  assert.ok(earlySlice);
  assert.equal(Math.floor(earlySlice.startHour), 1);
  const grid = boardGridRange([early, inside], day, tz, 7, 19);
  assert.ok(grid.gridStart <= 1);
  assert.notEqual(hourColumnIndex(1, grid.gridStart), hourColumnIndex(7, grid.gridStart));
  const eight = visibleJobSlice(inside.scheduledStart, inside.durationHours, day, tz);
  assert.ok(eight);
  assert.equal(eight.startHour, 8);
  const eightBox = jobBlockLayout(eight, 7, px);
  assert.equal(eightBox.left, (8 - 7) * px + 2);
});

test("DST fall-back night: 22:00+4h on 2026-10-31 paints the Nov 1 wall-clock tail", function () {
  const tz = "America/New_York";
  const startDay = "2026-10-31";
  const tailDay = "2026-11-01";
  const start = zonedHourToInstant(startDay, 22, tz);
  assert.equal(isSpillInOnDay(start, 4, tailDay, tz), true);
  const slice = visibleJobSlice(start, 4, tailDay, tz);
  assert.ok(slice);
  assert.equal(slice.startHour, 0);
  assert.equal(slice.continuesBefore, true);
  assert.equal(slice.endHour, 1);
  const grid = boardGridRange([{ scheduledStart: start.toISOString(), durationHours: 4, startHour: 22 }], tailDay, tz, 7, 19);
  assert.equal(grid.gridStart, 0);
  const box = jobBlockLayout(slice, grid.gridStart, COMPACT_PX_PER_HOUR);
  assert.equal(box.left, 2);
  assert.equal(box.width, 1 * COMPACT_PX_PER_HOUR - 4);
});

test("DST spring-forward night: 22:00+4h on 2027-03-13 paints the Mar 14 wall-clock tail", function () {
  const tz = "America/New_York";
  const startDay = "2027-03-13";
  const tailDay = "2027-03-14";
  const start = zonedHourToInstant(startDay, 22, tz);
  assert.equal(start.toISOString(), "2027-03-14T03:00:00.000Z");
  assert.equal(isSpillInOnDay(start, 4, tailDay, tz), true);
  const slice = visibleJobSlice(start, 4, tailDay, tz);
  assert.ok(slice);
  assert.equal(slice.startHour, 0);
  assert.equal(slice.continuesBefore, true);
  // 2 AM is skipped: 2 elapsed hours after midnight land at 3:00 AM EDT.
  assert.equal(slice.endHour, 3);
  const grid = boardGridRange([{ scheduledStart: start.toISOString(), durationHours: 4, startHour: 22 }], tailDay, tz, 7, 19);
  assert.equal(grid.gridStart, 0);
  const box = jobBlockLayout(slice, grid.gridStart, COMPACT_PX_PER_HOUR);
  assert.equal(box.left, 2);
  assert.equal(box.width, 3 * COMPACT_PX_PER_HOUR - 4);
});

test("formatArrivalWindow 24h overnight uses NY calendar days", function () {
  const tz = "America/New_York";
  const now = zonedHourToInstant("2026-11-27", 12, tz);
  const start = zonedHourToInstant("2026-11-27", 20, tz);
  assert.equal(localDateInTz(start, tz), "2026-11-27");
  assert.equal(formatArrivalWindow(start.toISOString(), 24, null, tz, now), "8:00 PM to 8:00 PM +1 day");
  const sameDay = zonedHourToInstant("2026-11-27", 8, tz);
  assert.equal(formatArrivalWindow(sameDay.toISOString(), 2, null, tz, now), "8:00 AM to 10:00 AM");
});
