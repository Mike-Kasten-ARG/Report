import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  applyAssign,
  arrivalRange,
  canReassign,
  canTransition,
  defaultSummaryForType,
  durationSelectHours,
  formatDurationHoursLabel,
  formatOverlapToast,
  illegalTransitionMessage,
  JOB_DURATIONS,
  MAX_DURATION_HOURS,
  mapsUrl,
  nextStatus,
  parseStartHour,
  reassignLockedMessage,
  telHref,
  validateNewJob,
} from "./jobsModel";
import { JOB_STATUSES, type JobStatus } from "./types";

const ALL: JobStatus[] = JOB_STATUSES.slice();

test("legal transitions: scheduled→dispatched→working→done; cancel; reopen", function () {
  assert.equal(canTransition("scheduled", "dispatched"), true);
  assert.equal(canTransition("dispatched", "working"), true);
  assert.equal(canTransition("working", "done"), true);
  assert.equal(canTransition("unassigned", "canceled"), true);
  assert.equal(canTransition("scheduled", "canceled"), true);
  assert.equal(canTransition("dispatched", "canceled"), true);
  assert.equal(canTransition("working", "canceled"), true);
  assert.equal(canTransition("canceled", "unassigned"), true);
  assert.equal(nextStatus("scheduled"), "dispatched");
  assert.equal(nextStatus("dispatched"), "working");
  assert.equal(nextStatus("working"), "done");
  assert.equal(nextStatus("unassigned"), null);
  assert.equal(nextStatus("done"), null);
});

test("invoiced is refused from every status", function () {
  for (let i = 0; i < ALL.length; i++) {
    assert.equal(canTransition(ALL[i], "invoiced"), false, ALL[i]);
  }
  assert.match(illegalTransitionMessage("done", "invoiced"), /Can't move a done job to invoiced/);
});

test("illegal moves: done/invoiced locked, unassigned cannot skip to dispatched", function () {
  assert.equal(canTransition("unassigned", "scheduled"), false);
  assert.equal(canTransition("unassigned", "dispatched"), false);
  assert.equal(canTransition("done", "working"), false);
  assert.equal(canTransition("invoiced", "done"), false);
  assert.equal(canTransition("canceled", "scheduled"), false);
  assert.equal(canTransition("working", "scheduled"), false);
});

test("assign rules: unassigned→scheduled; clear→unassigned + start null; dispatched stays", function () {
  const unassigned = applyAssign(
    { status: "unassigned", technicianId: null, scheduledStart: null },
    "tech-1",
    "2026-11-27T13:00:00.000Z"
  );
  assert.equal(unassigned.ok, true);
  if (!unassigned.ok) throw new Error("expected ok");
  assert.equal(unassigned.status, "scheduled");
  assert.equal(unassigned.technicianId, "tech-1");
  assert.equal(unassigned.scheduledStart, "2026-11-27T13:00:00.000Z");
  const cleared = applyAssign(
    { status: "scheduled", technicianId: "tech-1", scheduledStart: "2026-11-27T13:00:00.000Z" },
    null,
    "2026-11-27T13:00:00.000Z"
  );
  assert.equal(cleared.ok, true);
  if (!cleared.ok) throw new Error("expected ok");
  assert.equal(cleared.status, "unassigned");
  assert.equal(cleared.technicianId, null);
  assert.equal(cleared.scheduledStart, null);
  const dispatched = applyAssign(
    { status: "dispatched", technicianId: "tech-1", scheduledStart: "2026-11-27T13:00:00.000Z" },
    "tech-2",
    "2026-11-27T14:00:00.000Z"
  );
  assert.equal(dispatched.ok, true);
  if (!dispatched.ok) throw new Error("expected ok");
  assert.equal(dispatched.status, "dispatched");
  assert.equal(dispatched.technicianId, "tech-2");
});

test("applyAssign refuses done, invoiced, and canceled", function () {
  const locked: JobStatus[] = ["done", "invoiced", "canceled"];
  for (let i = 0; i < locked.length; i++) {
    assert.equal(canReassign(locked[i]), false);
    const clear = applyAssign(
      { status: locked[i], technicianId: "tech-1", scheduledStart: "2026-11-27T13:00:00.000Z" },
      null,
      null
    );
    assert.equal(clear.ok, false);
    if (clear.ok) throw new Error("expected fail");
    assert.equal(clear.error, reassignLockedMessage(locked[i]));
    const give = applyAssign(
      { status: locked[i], technicianId: null, scheduledStart: null },
      "tech-1",
      "2026-11-27T13:00:00.000Z"
    );
    assert.equal(give.ok, false);
  }
});

test("reassignLockedMessage uses an before a vowel", function () {
  assert.equal(reassignLockedMessage("invoiced"), "Can't reassign an invoiced job.");
  assert.equal(reassignLockedMessage("unassigned"), "Can't reassign an unassigned job.");
  assert.equal(reassignLockedMessage("done"), "Can't reassign a done job.");
  assert.equal(reassignLockedMessage("canceled"), "Can't reassign a canceled job.");
});

test("parseStartHour snaps to 30 minutes and rejects out of range", function () {
  assert.equal(parseStartHour(9), 9);
  assert.equal(parseStartHour(9.25), 9.5);
  assert.equal(parseStartHour(0), 0);
  assert.equal(parseStartHour(23.5), 23.5);
  assert.equal(parseStartHour(24), null);
  assert.equal(parseStartHour(99), null);
  assert.equal(parseStartHour(-30), null);
  assert.equal(parseStartHour(1e20), null);
});

test("validateNewJob rejects rollover dates", function () {
  const cid = "11111111-1111-4111-8111-111111111111";
  const lid = "22222222-2222-4222-8222-222222222222";
  const bad = validateNewJob({ customerId: cid, locationId: lid, date: "2026-02-31" });
  assert.equal(bad.ok, false);
});

test("validateNewJob: duration, type, missing location, default summary", function () {
  const cid = "11111111-1111-4111-8111-111111111111";
  const lid = "22222222-2222-4222-8222-222222222222";
  const badDur = validateNewJob({ customerId: cid, locationId: lid, durationHours: 2.25 });
  assert.equal(badDur.ok, false);
  const badType = validateNewJob({ customerId: cid, locationId: lid, jobType: "Inspection" });
  assert.equal(badType.ok, false);
  const missingLoc = validateNewJob({ customerId: cid });
  assert.equal(missingLoc.ok, false);
  if (missingLoc.ok) throw new Error("expected fail");
  assert.equal(missingLoc.field, "locationId");
  const ok = validateNewJob({ customerId: cid, locationId: lid, jobType: "Repair" });
  assert.equal(ok.ok, true);
  if (!ok.ok) throw new Error("expected ok");
  assert.equal(ok.value.summary, "Repair visit");
  assert.equal(defaultSummaryForType("Maintenance"), "Maintenance visit");
});

test("arrivalRange uses window minutes when set, otherwise duration", function () {
  const start = "2026-11-27T13:00:00.000Z";
  const withWindow = arrivalRange({ scheduledStart: start, durationHours: 2, arrivalWindowMinutes: 60 });
  assert.ok(withWindow);
  assert.equal(withWindow && withWindow.end.getTime() - withWindow.start.getTime(), 60 * 60 * 1000);
  const noWindow = arrivalRange({ scheduledStart: start, durationHours: 2, arrivalWindowMinutes: null });
  assert.ok(noWindow);
  assert.equal(noWindow && noWindow.end.getTime() - noWindow.start.getTime(), 2 * 60 * 60 * 1000);
  assert.equal(arrivalRange({ scheduledStart: null, durationHours: 2, arrivalWindowMinutes: null }), null);
});

test("formatOverlapToast lists every conflict", function () {
  assert.equal(formatOverlapToast([{ number: 1047 }], "Marcus"), "Saved. Overlaps #1047 for Marcus.");
  assert.equal(
    formatOverlapToast([{ number: 1047 }, { number: 1054 }], "Marcus"),
    "Saved. Overlaps #1047 and #1054 for Marcus."
  );
  assert.equal(
    formatOverlapToast([{ number: 1 }, { number: 2 }, { number: 3 }], null),
    "Saved. Overlaps #1, #2, and #3."
  );
});

test("mapsUrl encodes address parts", function () {
  const url = mapsUrl({ address: "1 Main St", city: "Town", state: "MN", zip: "55000" });
  assert.equal(url.indexOf("https://www.google.com/maps/search/?api=1&query="), 0);
  assert.ok(url.indexOf(encodeURIComponent("1 Main St")) >= 0);
  assert.ok(url.indexOf("%20") >= 0 || url.indexOf("Town") >= 0);
  assert.equal(telHref("(555) 010-0001"), "tel:5550100001");
  assert.equal(telHref(null), null);
});

test("UI job forms still cap duration at 8h", function () {
  assert.equal(MAX_DURATION_HOURS, 8);
  assert.equal(JOB_DURATIONS[JOB_DURATIONS.length - 1], 8);
  assert.equal((JOB_DURATIONS as readonly number[]).indexOf(24), -1);
  const here = dirname(fileURLToPath(import.meta.url));
  const modal = readFileSync(join(here, "../../components/service/NewJobModal.tsx"), "utf8");
  const schedule = readFileSync(join(here, "../../components/service/jobs/JobScheduleCard.tsx"), "utf8");
  assert.match(modal, /JOB_DURATIONS\.map/);
  assert.match(schedule, /durationSelectHours\(value\)/);
  assert.doesNotMatch(schedule, /JOB_DURATIONS\.map/);
});

test("durationSelectHours keeps JOB_DURATIONS and adds a non-list current value", function () {
  assert.deepEqual(durationSelectHours(2), [1, 1.5, 2, 3, 4, 6, 8]);
  assert.deepEqual(durationSelectHours(1.5), [1, 1.5, 2, 3, 4, 6, 8]);
  assert.deepEqual(durationSelectHours(24), [1, 1.5, 2, 3, 4, 6, 8, 24]);
  assert.deepEqual(durationSelectHours(10), [1, 1.5, 2, 3, 4, 6, 8, 10]);
  assert.equal(durationSelectHours(24).indexOf(24) >= 0, true);
  assert.equal(formatDurationHoursLabel(24), "24 h");
  assert.equal(formatDurationHoursLabel(1.5), "1.5 h");
  const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "jobsModel.ts"), "utf8");
  assert.match(src, /if \(Number\.isFinite\(current\) && !found\)/);
  assert.match(src, /out\.push\(current\)/);
});
