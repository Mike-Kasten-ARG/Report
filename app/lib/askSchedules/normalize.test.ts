import test from "node:test";
import assert from "node:assert/strict";
import {
  cadenceLabel,
  daysOfWeekForCadence,
  isAskScheduleDue,
  mergeRecipients,
  normalizeAskSendTime,
  normalizeAskTimezone,
  normalizeCadence,
  normalizeOwnerEmail,
  requireOwnerEmail,
} from "./normalize";

test("cadence collapses to daily | weekdays", function () {
  assert.equal(normalizeCadence("daily"), "daily");
  assert.equal(normalizeCadence("DAILY"), "daily");
  assert.equal(normalizeCadence("weekdays"), "weekdays");
  assert.equal(normalizeCadence(""), "weekdays");
  assert.equal(normalizeCadence(null), "weekdays");
  assert.equal(normalizeCadence("weekly"), "weekdays");
  assert.deepEqual(daysOfWeekForCadence("daily"), [0, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(daysOfWeekForCadence("weekdays"), [1, 2, 3, 4, 5]);
  assert.equal(cadenceLabel("daily"), "Daily");
  assert.equal(cadenceLabel("weekdays"), "Weekdays");
});

test("owner email and extras merge without duplicates", function () {
  assert.equal(normalizeOwnerEmail("  Mike@Company.COM "), "mike@company.com");
  assert.equal(normalizeOwnerEmail("not-an-email"), "");
  assert.throws(function () {
    requireOwnerEmail("nope");
  }, /required/i);
  assert.deepEqual(mergeRecipients("mike@company.com", ["ops@company.com", "mike@company.com", "bad"]), [
    "mike@company.com",
    "ops@company.com",
  ]);
  assert.deepEqual(mergeRecipients("", ["ops@company.com"]), ["ops@company.com"]);
});

test("timezone stays America/New_York unless a real zone is provided", function () {
  assert.equal(normalizeAskTimezone(""), "America/New_York");
  assert.equal(normalizeAskTimezone("not-a-zone"), "America/New_York");
  assert.equal(normalizeAskTimezone("America/Chicago"), "America/Chicago");
  assert.equal(normalizeAskSendTime("7:05"), "07:05");
  assert.equal(normalizeAskSendTime("nope"), "07:00");
});

test("due window honors cadence, send time, and already-sent date", function () {
  const wednesdayMorning = new Date("2026-09-16T12:00:00.000Z");
  const wednesdayEarly = new Date("2026-09-16T10:00:00.000Z");
  const saturday = new Date("2026-09-19T16:00:00.000Z");

  const paused = isAskScheduleDue({
    enabled: false,
    cadence: "weekdays",
    sendTime: "07:00",
    timezone: "America/New_York",
    lastSentLocalDate: null,
    now: wednesdayMorning,
  });
  assert.equal(paused.due, false);
  assert.equal(paused.reason, "disabled");

  const weekend = isAskScheduleDue({
    enabled: true,
    cadence: "weekdays",
    sendTime: "07:00",
    timezone: "America/New_York",
    lastSentLocalDate: null,
    now: saturday,
  });
  assert.equal(weekend.due, false);
  assert.equal(weekend.reason, "wrong_day");

  const dailyWeekend = isAskScheduleDue({
    enabled: true,
    cadence: "daily",
    sendTime: "07:00",
    timezone: "America/New_York",
    lastSentLocalDate: null,
    now: saturday,
  });
  assert.equal(dailyWeekend.due, true);

  const before = isAskScheduleDue({
    enabled: true,
    cadence: "weekdays",
    sendTime: "07:00",
    timezone: "America/New_York",
    lastSentLocalDate: null,
    now: wednesdayEarly,
  });
  assert.equal(before.due, false);
  assert.equal(before.reason, "before_send_time");

  const due = isAskScheduleDue({
    enabled: true,
    cadence: "weekdays",
    sendTime: "07:00",
    timezone: "America/New_York",
    lastSentLocalDate: null,
    now: wednesdayMorning,
  });
  assert.equal(due.due, true);
  assert.equal(due.clock.localDate, "2026-09-16");

  const already = isAskScheduleDue({
    enabled: true,
    cadence: "weekdays",
    sendTime: "07:00",
    timezone: "America/New_York",
    lastSentLocalDate: due.clock.localDate,
    now: wednesdayMorning,
  });
  assert.equal(already.due, false);
  assert.equal(already.reason, "already_sent");
});
