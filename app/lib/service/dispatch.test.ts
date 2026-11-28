import assert from "node:assert/strict";
import { test } from "node:test";
import {
  bookedHours,
  clampStart,
  dropToStartHour,
  findOverlaps,
  formatHour,
  isValidYmd,
  parseDateParam,
  safeTimezone,
  snapHalfHour,
  startTimeOptions,
  withDayDefaults,
} from "./dispatch";

test("snapHalfHour rounds to 30 minutes", function () {
  assert.equal(snapHalfHour(8.24), 8);
  assert.equal(snapHalfHour(8.25), 8.5);
  assert.equal(snapHalfHour(8.74), 8.5);
  assert.equal(snapHalfHour(8.76), 9);
});

test("clampStart stays inside the day window", function () {
  assert.equal(clampStart(6, 2, 7, 19), 7);
  assert.equal(clampStart(18, 2, 7, 19), 17);
  assert.equal(clampStart(10, 2, 7, 19), 10);
  assert.equal(clampStart(7, 14, 7, 19), 7);
});

test("dropToStartHour uses grab offset at 64 and 84 px/h", function () {
  assert.equal(dropToStartHour(100, 0, 0, 64, 7, 2, 19), 8.5);
  assert.equal(dropToStartHour(100, 0, 32, 64, 7, 2, 19), 8);
  assert.equal(dropToStartHour(168, 0, 0, 84, 7, 2, 19), 9);
  assert.equal(dropToStartHour(168, 0, 42, 84, 7, 2, 19), 8.5);
});

test("dropToStartHour on a widened grid keeps working-hours clamp", function () {
  assert.equal(dropToStartHour(9 * 64, 0, 0, 64, 7, 2, 19, 1), 10);
  assert.equal(dropToStartHour(0, 0, 0, 64, 7, 2, 19, 1), 7);
  assert.equal(dropToStartHour(22 * 64, 0, 0, 64, 7, 2, 19, 1), 17);
});

test("startTimeOptions for dur 2 from 7–19", function () {
  const opts = startTimeOptions(7, 19, 2);
  assert.equal(opts[0], 7);
  assert.equal(opts[opts.length - 1], 17);
  assert.equal(opts.length, 21);
});

test("findOverlaps: intersect yes, back-to-back no, other tech no, canceled ignored", function () {
  const a = {
    id: "a",
    technicianId: "t1",
    scheduledStart: "2026-11-27T13:00:00.000Z",
    durationHours: 2,
    status: "scheduled",
  };
  const overlap = {
    id: "b",
    technicianId: "t1",
    scheduledStart: "2026-11-27T14:00:00.000Z",
    durationHours: 2,
    status: "scheduled",
  };
  const back = {
    id: "c",
    technicianId: "t1",
    scheduledStart: "2026-11-27T15:00:00.000Z",
    durationHours: 1,
    status: "scheduled",
  };
  const otherTech = {
    id: "d",
    technicianId: "t2",
    scheduledStart: "2026-11-27T13:30:00.000Z",
    durationHours: 2,
    status: "scheduled",
  };
  const canceled = {
    id: "e",
    technicianId: "t1",
    scheduledStart: "2026-11-27T13:30:00.000Z",
    durationHours: 2,
    status: "canceled",
  };
  assert.equal(findOverlaps([a, overlap]).length, 1);
  assert.equal(findOverlaps([a, back]).length, 0);
  assert.equal(findOverlaps([a, otherTech]).length, 0);
  assert.equal(findOverlaps([a, canceled]).length, 0);
});

test("bookedHours sums a tech's jobs and skips canceled", function () {
  const jobs = [
    { technicianId: "t1", durationHours: 2, status: "done" },
    { technicianId: "t1", durationHours: 2.5, status: "scheduled" },
    { technicianId: "t1", durationHours: 3, status: "canceled" },
    { technicianId: "t2", durationHours: 4, status: "working" },
  ];
  assert.equal(bookedHours(jobs, "t1"), 4.5);
  assert.equal(bookedHours(jobs, "t2"), 4);
});

test("formatHour", function () {
  assert.equal(formatHour(13.5), "1:30 PM");
  assert.equal(formatHour(12), "12:00 PM");
  assert.equal(formatHour(0), "12:00 AM");
  assert.equal(formatHour(8), "8:00 AM");
});

test("isValidYmd rejects rollover calendar dates", function () {
  assert.equal(isValidYmd("2026-11-27"), true);
  assert.equal(isValidYmd("2026-02-31"), false);
  assert.equal(isValidYmd("2026-13-45"), false);
  assert.equal(isValidYmd("2026-02-28"), true);
  assert.equal(parseDateParam("2026-02-31", "America/New_York", new Date("2026-11-27T12:00:00.000Z")), "2026-11-27");
});

test("safeTimezone falls back for invalid IANA names", function () {
  assert.equal(safeTimezone("America/Chicago"), "America/Chicago");
  assert.equal(safeTimezone("Not/AZone"), "America/New_York");
  assert.equal(safeTimezone(""), "America/New_York");
});

test("withDayDefaults: missing settings row is 7–19 America/New_York", function () {
  assert.deepEqual(withDayDefaults(null), {
    timezone: "America/New_York",
    dayStartHour: 7,
    dayEndHour: 19,
  });
  assert.deepEqual(withDayDefaults(undefined), {
    timezone: "America/New_York",
    dayStartHour: 7,
    dayEndHour: 19,
  });
  assert.deepEqual(withDayDefaults({}), {
    timezone: "America/New_York",
    dayStartHour: 7,
    dayEndHour: 19,
  });
  assert.equal(withDayDefaults({ timezone: "Not/AZone", dayStartHour: Number.NaN }).timezone, "America/New_York");
  assert.equal(withDayDefaults({ timezone: "Not/AZone" }).dayStartHour, 7);
  assert.equal(withDayDefaults({ timezone: "Not/AZone" }).dayEndHour, 19);
  assert.equal(withDayDefaults({ timezone: "America/Chicago", dayStartHour: 6, dayEndHour: 18 }).timezone, "America/Chicago");
});
