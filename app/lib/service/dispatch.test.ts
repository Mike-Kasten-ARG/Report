import assert from "node:assert/strict";
import { test } from "node:test";
import {
  bookedHours,
  calendarDaysBetween,
  clampStart,
  dropToStartHour,
  findOverlaps,
  formatArrivalWindow,
  formatHour,
  isInWorkingBand,
  isValidYmd,
  parseDateParam,
  safeTimezone,
  snapHalfHour,
  startOverrunsDayEnd,
  startPastDayEndMessage,
  startTimeOptions,
  withDayDefaults,
  zonedHourToInstant,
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

test("startOverrunsDayEnd is inclusive at dayEnd - duration", function () {
  assert.equal(startOverrunsDayEnd(17, 2, 19), false);
  assert.equal(startOverrunsDayEnd(18, 2, 19), true);
  assert.equal(startOverrunsDayEnd(17.5, 1.5, 19), false);
  assert.equal(startOverrunsDayEnd(18, 1, 19), false);
  assert.equal(isInWorkingBand(17, 7, 19), true);
  assert.equal(isInWorkingBand(19, 7, 19), false);
  assert.equal(isInWorkingBand(22, 7, 19), false);
  assert.equal(isInWorkingBand(6, 7, 19), false);
  assert.equal(startPastDayEndMessage(2, 19), "This job would run past the end of the day (7 PM). Pick a start at or before 5 PM.");
  assert.equal(startPastDayEndMessage(1.5, 19), "This job would run past the end of the day (7 PM). Pick a start at or before 5:30 PM.");
});

test("startTimeOptions only offers starts that finish by the working-day end", function () {
  const oneHour = startTimeOptions(7, 19, 1);
  assert.equal(oneHour[0], 7);
  assert.equal(oneHour[oneHour.length - 1], 18);
  assert.ok(oneHour.indexOf(18) >= 0);

  const twoHour = startTimeOptions(7, 19, 2);
  assert.equal(twoHour[twoHour.length - 1], 17);
  assert.equal(twoHour.indexOf(18), -1);
  assert.ok(twoHour.every(function (h) {
    return h + 2 <= 19 + 1e-9;
  }));

  const eightHour = startTimeOptions(7, 19, 8);
  assert.equal(eightHour[0], 7);
  assert.equal(eightHour[eightHour.length - 1], 11);
  assert.equal(eightHour.indexOf(12), -1);
  assert.ok(eightHour.every(function (h) {
    return h + 8 <= 19 + 1e-9;
  }));

  const oneAndHalf = startTimeOptions(7, 19, 1.5);
  assert.equal(oneAndHalf[oneAndHalf.length - 1], 17.5);
  assert.equal(oneAndHalf.indexOf(18), -1);
  assert.ok(oneAndHalf.indexOf(17.5) >= 0);

  const fractionalDay = startTimeOptions(7.5, 18.5, 1);
  assert.equal(fractionalDay[0], 7.5);
  assert.equal(fractionalDay[fractionalDay.length - 1], 17.5);
  assert.ok(fractionalDay.every(function (h) {
    return h + 1 <= 18.5 + 1e-9;
  }));

  const twoOnFractional = startTimeOptions(7.5, 18.5, 2);
  assert.equal(twoOnFractional[twoOnFractional.length - 1], 16.5);
  assert.equal(twoOnFractional.indexOf(17), -1);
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

test("formatArrivalWindow marks overnight and multi-day ends", function () {
  const tz = "America/New_York";
  const now = zonedHourToInstant("2026-11-27", 12, tz);
  const eightAm = zonedHourToInstant("2026-11-27", 8, tz).toISOString();
  assert.equal(formatArrivalWindow(eightAm, 2, null, tz, now), "8:00 AM to 10:00 AM");
  const eightPm = zonedHourToInstant("2026-11-27", 20, tz).toISOString();
  assert.equal(formatArrivalWindow(eightPm, 24, null, tz, now), "8:00 PM to 8:00 PM +1 day");
  const elevenPm = zonedHourToInstant("2026-11-27", 23, tz).toISOString();
  assert.equal(formatArrivalWindow(elevenPm, 2, null, tz, now), "11:00 PM to 1:00 AM +1 day");
  assert.equal(calendarDaysBetween("2026-11-27", "2026-11-28"), 1);
  assert.equal(calendarDaysBetween("2026-11-27", "2026-11-27"), 0);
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
