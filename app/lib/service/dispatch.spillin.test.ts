import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import {
  afterHoursCue,
  beforeHoursCue,
  boardGridRange,
  boardInitialScrollLeft,
  boardJobsForGrid,
  bookedHours,
  COMPACT_PX_PER_HOUR,
  formatShortMonthDay,
  isSpillInOnDay,
  jobBlockLayout,
  layoutJobOnBoard,
  offHoursCueAriaLabel,
  offHoursCueLabel,
  spillInAriaLabel,
  visibleJobSlice,
  zonedHourToInstant,
} from "./dispatch";

const TZ = "America/New_York";
const DAY = "2026-11-26";
const NEXT = "2026-11-27";
const NEXT2 = "2026-11-28";
const PX = COMPACT_PX_PER_HOUR;

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "../../..");

function jobAt(ymd: string, hour: number, durationHours: number, id?: string) {
  return {
    id: id,
    scheduledStart: zonedHourToInstant(ymd, hour, TZ).toISOString(),
    durationHours: durationHours,
    startHour: hour,
  };
}

test("spill-in tail is included on D+1 and excluded on D+2", function () {
  const start = zonedHourToInstant(DAY, 22, TZ);
  assert.equal(isSpillInOnDay(start, 4, DAY, TZ), false);
  assert.equal(isSpillInOnDay(start, 4, NEXT, TZ), true);
  assert.equal(isSpillInOnDay(start, 4, NEXT2, TZ), false);
  const day2 = visibleJobSlice(start, 4, NEXT, TZ);
  assert.ok(day2);
  assert.equal(day2.startHour, 0);
  assert.equal(day2.endHour, 2);
  assert.equal(day2.continuesBefore, true);
  const day3 = visibleJobSlice(start, 4, NEXT2, TZ);
  assert.equal(day3, null);
});

test("a job ending exactly at 00:00 has no spill-in tail", function () {
  const start = zonedHourToInstant(DAY, 22, TZ);
  assert.equal(isSpillInOnDay(start, 2, NEXT, TZ), false);
  assert.equal(visibleJobSlice(start, 2, NEXT, TZ), null);
  const slice = visibleJobSlice(start, 2, DAY, TZ);
  assert.ok(slice);
  assert.equal(slice.endHour, 24);
  assert.equal(slice.continuesAfter, false);
});

test("lookback cap: a 24h job spills at most onto the next calendar day", function () {
  const long = jobAt(DAY, 1, 24);
  assert.equal(isSpillInOnDay(long.scheduledStart, 24, NEXT, TZ), true);
  assert.equal(isSpillInOnDay(long.scheduledStart, 24, NEXT2, TZ), false);
  const tooOld = zonedHourToInstant("2026-11-25", 1, TZ);
  assert.equal(isSpillInOnDay(tooOld, 24, NEXT, TZ), false);
});

test("bookedHours is unchanged by spill-in tails", function () {
  const onDay = { technicianId: "t1", durationHours: 2, status: "scheduled" };
  const spill = { technicianId: "t1", durationHours: 4, status: "scheduled" };
  assert.equal(bookedHours([onDay], "t1"), 2);
  assert.equal(bookedHours([onDay, spill], "t1"), 6);
  assert.equal(bookedHours([onDay], "t1"), bookedHours([onDay], "t1"));
});

test("boardGridRange includes a 00:00–02:00 spill-in tail", function () {
  const spill = jobAt(DAY, 22, 4);
  const inHours = jobAt(NEXT, 8, 2);
  const without = boardGridRange([inHours], NEXT, TZ, 7, 19);
  assert.equal(without.gridStart, 7);
  assert.equal(without.gridEnd, 19);
  const withTail = boardGridRange(boardJobsForGrid({ jobs: [inHours], spillIns: [spill] }), NEXT, TZ, 7, 19);
  assert.equal(withTail.gridStart, 0);
  assert.equal(withTail.gridEnd, 19);
  const laid = layoutJobOnBoard(spill, NEXT, TZ, withTail.gridStart, PX);
  assert.ok(laid);
  assert.equal(laid.slice.startHour, 0);
  assert.equal(laid.slice.endHour, 2);
  assert.equal(laid.left, 2);
  assert.equal(laid.width, 2 * PX - 4);
  const box = jobBlockLayout(laid.slice, withTail.gridStart, PX);
  assert.equal(box.left, 2);
});

test("in-hours-only days with no spill-ins keep the 7–19 grid", function () {
  const inHours = jobAt(NEXT, 8, 2);
  const a = boardGridRange([inHours], NEXT, TZ, 7, 19);
  const b = boardGridRange(boardJobsForGrid({ jobs: [inHours], spillIns: [] }), NEXT, TZ, 7, 19);
  assert.deepEqual(a, { gridStart: 7, gridEnd: 19 });
  assert.deepEqual(b, a);
  const same = [inHours];
  assert.equal(boardJobsForGrid({ jobs: same, spillIns: [] }), same);
  assert.equal(boardJobsForGrid({ jobs: same }), same);
});

test("spill-in alone is a before cue target but is not counted in the label", function () {
  const spill = { ...jobAt(DAY, 22, 4, "spill-1060"), id: "spill-1060" };
  const inHours = { ...jobAt(NEXT, 8, 2, "in-hours"), id: "in-hours" };
  const cue = beforeHoursCue([inHours], NEXT, TZ, 7, [spill]);
  assert.ok(cue);
  assert.equal(cue.count, 0);
  assert.equal(cue.spillInCount, 1);
  assert.equal(cue.targetStartHour, 0);
  assert.equal(cue.targetJobId, "spill-1060");
  assert.equal(offHoursCueLabel("before", cue.count, 7), "← continued from previous day");
  assert.equal(offHoursCueAriaLabel("before", cue.count, 7), "earlier, continued from previous day");
  const mixed = beforeHoursCue([{ ...jobAt(NEXT, 5, 1, "early"), id: "early" }], NEXT, TZ, 7, [spill]);
  assert.ok(mixed);
  assert.equal(mixed.count, 1);
  assert.equal(mixed.spillInCount, 1);
  assert.equal(mixed.targetJobId, "spill-1060");
  assert.equal(offHoursCueLabel("before", mixed.count, 7), "← 1 job before 7 AM");
});

test("spill-in that intersects the working band opens at the band; tail-only opens at 0", function () {
  const tail = jobAt(DAY, 22, 4);
  const tailGrid = boardGridRange([tail], NEXT, TZ, 7, 19);
  assert.equal(tailGrid.gridStart, 0);
  assert.equal(boardInitialScrollLeft([tail], NEXT, TZ, tailGrid.gridStart, 7, 19, PX), 0);

  const longSpill = jobAt(DAY, 22, 12);
  const longGrid = boardGridRange([longSpill], NEXT, TZ, 7, 19);
  assert.equal(longGrid.gridStart, 0);
  const longSlice = visibleJobSlice(longSpill.scheduledStart, 12, NEXT, TZ);
  assert.ok(longSlice);
  assert.ok(longSlice.endHour > 7);
  assert.equal(boardInitialScrollLeft([longSpill], NEXT, TZ, longGrid.gridStart, 7, 19, PX), 7 * PX);

  const mixed = [jobAt(NEXT, 8, 2), tail];
  const mixedGrid = boardGridRange(mixed, NEXT, TZ, 7, 19);
  assert.equal(mixedGrid.gridStart, 0);
  assert.equal(boardInitialScrollLeft(mixed, NEXT, TZ, mixedGrid.gridStart, 7, 19, PX), 7 * PX);
});

test("spill-in after-hours extent is a scroll target but not a cue count", function () {
  const longSpill = { ...jobAt(DAY, 20, 24, "long-spill"), id: "long-spill" };
  const cue = afterHoursCue([], NEXT, TZ, 19, [longSpill]);
  assert.ok(cue);
  assert.equal(cue.count, 0);
  assert.equal(cue.spillInCount, 1);
  assert.equal(cue.targetJobId, "long-spill");
  assert.ok(cue.targetEndHour > 19);
});

test("spillInAriaLabel names the job, previous date, and until hour", function () {
  assert.equal(formatShortMonthDay(DAY, TZ), "Nov 26");
  assert.equal(
    spillInAriaLabel(1060, "Alvarez", DAY, 2, TZ),
    "Job #1060 Alvarez, continued from Nov 26, until 2:00 AM"
  );
});

test("TechRow paints spill-ins as non-drag blocks; loadBoard bookedHours ignores them", function () {
  const techSrc = readFileSync(join(repoRoot, "app/components/service/dispatch/TechRow.tsx"), "utf8");
  const storeSrc = readFileSync(join(repoRoot, "app/lib/service/jobsStore.ts"), "utf8");
  const gridSrc = readFileSync(join(repoRoot, "app/components/service/dispatch/BoardGrid.tsx"), "utf8");
  const css = readFileSync(join(repoRoot, "app/components/service/jobs/serviceJobs.css"), "utf8");
  assert.match(techSrc, /spillIns/);
  assert.match(techSrc, /spillInAriaLabel/);
  assert.match(techSrc, /draggable=\{false\}/);
  assert.match(techSrc, /overlapping=\{false\}/);
  assert.match(techSrc, /spillIn/);
  assert.match(storeSrc, /bookedHours\(jobs, id\)/);
  assert.doesNotMatch(storeSrc, /bookedHours\(\s*spillIns/);
  assert.doesNotMatch(storeSrc, /bookedHours\(\s*jobs\.concat/);
  assert.match(storeSrc, /spillIns: spillIns/);
  assert.match(storeSrc, /function boardSpillInRangeSql/);
  assert.match(storeSrc, /boardJobSelect \+ boardSpillInRangeSql\("\$2"\)/);
  assert.match(storeSrc, /::timestamptz AND j\.scheduled_start \+ \(j\.duration_hours \* interval '1 hour'\) > "/);
  assert.match(gridSrc, /beforeHoursCue\(drawnJobs, board\.date, board\.timezone, board\.dayStartHour, drawnSpillIns\)/);
  assert.match(gridSrc, /drawnJobs\.concat\(drawnSpillIns\)/);
  assert.match(css, /\.svc-job-spillin/);
});
