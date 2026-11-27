import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import {
  boardGridRange,
  COMPACT_PX_PER_HOUR,
  formatHour,
  hourColumnIndex,
  jobBlockLayout,
  afterHoursCue,
  beforeHoursCue,
  initialScrollLeft,
  layoutJobOnBoard,
  offHoursCueLabel,
  offHoursCueRevealed,
  visibleJobSlice,
  withDayDefaults,
  workingHoursBand,
  zonedHourToInstant,
} from "./dispatch";

const TZ = "America/New_York";
const DAY = "2026-11-27";
const PX = COMPACT_PX_PER_HOUR;

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "../../..");

function jobAt(ymd: string, hour: number, durationHours: number, tz = TZ) {
  return {
    scheduledStart: zonedHourToInstant(ymd, hour, tz).toISOString(),
    durationHours: durationHours,
    startHour: hour,
  };
}

/** Main's TechRow: Math.max(job.startHour, dayStart) then (start - dayStart) * px. */
function oldClampedLeft(startHour: number, dayStart: number, pxPerHour: number): number {
  const start = Math.max(startHour, dayStart);
  return (start - dayStart) * pxPerHour + 2;
}

test("1 AM job on a 7–19 day is not placed in the 7 AM column", function () {
  const job = jobAt(DAY, 1, 2);
  const slice = visibleJobSlice(job.scheduledStart, job.durationHours, DAY, TZ);
  assert.ok(slice);
  assert.equal(slice.startHour, 1);
  assert.equal(slice.endHour, 3);
  const grid = boardGridRange([job], DAY, TZ, 7, 19);
  assert.equal(grid.gridStart, 1);
  assert.equal(grid.gridEnd, 19);
  assert.equal(hourColumnIndex(1, grid.gridStart), 0);
  assert.equal(hourColumnIndex(7, grid.gridStart), 6);
  const layout = jobBlockLayout(slice, grid.gridStart, PX);
  assert.equal(layout.left, 2);
  assert.equal(oldClampedLeft(1, 7, PX), 2);
  assert.notEqual(hourColumnIndex(1, grid.gridStart), hourColumnIndex(7, grid.gridStart));
  assert.equal(formatHour(slice.startHour), "1:00 AM");
  const sevenAmLeft = (7 - grid.gridStart) * PX + 2;
  assert.ok(layout.left < sevenAmLeft, "1 AM block is left of the 7 AM column");
});

test("9 PM job sits in the 9 PM column, not the last working-hours column", function () {
  const job = jobAt(DAY, 21, 2);
  const slice = visibleJobSlice(job.scheduledStart, job.durationHours, DAY, TZ);
  assert.ok(slice);
  assert.equal(slice.startHour, 21);
  assert.equal(slice.endHour, 23);
  const grid = boardGridRange([job], DAY, TZ, 7, 19);
  assert.equal(grid.gridStart, 7);
  assert.equal(grid.gridEnd, 23);
  assert.equal(hourColumnIndex(21, grid.gridStart), 14);
  assert.equal(hourColumnIndex(18, grid.gridStart), 11);
  const layout = jobBlockLayout(slice, grid.gridStart, PX);
  const lastWorkingLeft = (18 - grid.gridStart) * PX + 2;
  assert.ok(layout.left > lastWorkingLeft);
  assert.equal(layout.width, 2 * PX - 4);
});

test("6–8 AM partial overlap keeps a 2h extent and starts at 6 AM", function () {
  const job = jobAt(DAY, 6, 2);
  const slice = visibleJobSlice(job.scheduledStart, job.durationHours, DAY, TZ);
  assert.ok(slice);
  assert.equal(slice.startHour, 6);
  assert.equal(slice.endHour, 8);
  assert.equal(slice.continuesBefore, false);
  assert.equal(slice.continuesAfter, false);
  const grid = boardGridRange([job], DAY, TZ, 7, 19);
  assert.equal(grid.gridStart, 6);
  assert.equal(grid.gridEnd, 19);
  const layout = jobBlockLayout(slice, grid.gridStart, PX);
  assert.equal(layout.left, 2);
  assert.equal(layout.width, 2 * PX - 4);
  const sevenAmLeft = (7 - grid.gridStart) * PX + 2;
  assert.ok(layout.left < sevenAmLeft);
  const oldShrunkWidth = 1 * PX - 4;
  assert.notEqual(layout.width, oldShrunkWidth);
});

test("6 PM–9 PM partial overlap is not shrunk to the 7 PM edge", function () {
  const job = jobAt(DAY, 18, 3);
  const slice = visibleJobSlice(job.scheduledStart, job.durationHours, DAY, TZ);
  assert.ok(slice);
  assert.equal(slice.startHour, 18);
  assert.equal(slice.endHour, 21);
  const grid = boardGridRange([job], DAY, TZ, 7, 19);
  assert.equal(grid.gridEnd, 21);
  const layout = jobBlockLayout(slice, grid.gridStart, PX);
  assert.equal(layout.width, 3 * PX - 4);
  const shrunkToWindow = (19 - 18) * PX - 4;
  assert.notEqual(layout.width, shrunkToWindow);
});

test("layout helper: day-1 clip of 22:00+4h is 22:00–24:00 continuesAfter", function () {
  const start = zonedHourToInstant(DAY, 22, TZ);
  const day1 = visibleJobSlice(start, 4, DAY, TZ);
  assert.ok(day1);
  assert.equal(day1.startHour, 22);
  assert.equal(day1.endHour, 24);
  assert.equal(day1.continuesBefore, false);
  assert.equal(day1.continuesAfter, true);
  const grid1 = boardGridRange([{ scheduledStart: start.toISOString(), durationHours: 4, startHour: 22 }], DAY, TZ, 7, 19);
  assert.equal(grid1.gridEnd, 24);
  const box1 = jobBlockLayout(day1, grid1.gridStart, PX);
  assert.equal(box1.width, 2 * PX - 4);
});

// Helper-only: loadBoard still returns jobs that start on the displayed day, so
// the board does not paint this 00:00 tail. Day 2 matches main until Coder 1
// returns spill-in rows.
test("layout helper only (board does not paint the tail): day-2 clip of 22:00+4h is 00:00–02:00 continuesBefore", function () {
  const start = zonedHourToInstant(DAY, 22, TZ);
  const next = "2026-11-28";
  const day2 = visibleJobSlice(start, 4, next, TZ);
  assert.ok(day2);
  assert.equal(day2.startHour, 0);
  assert.equal(day2.endHour, 2);
  assert.equal(day2.continuesBefore, true);
  assert.equal(day2.continuesAfter, false);
  const grid2 = boardGridRange([{ scheduledStart: start.toISOString(), durationHours: 4, startHour: 22 }], next, TZ, 7, 19);
  assert.equal(grid2.gridStart, 0);
  const box2 = jobBlockLayout(day2, grid2.gridStart, PX);
  assert.equal(box2.left, 2);
  assert.equal(box2.width, 2 * PX - 4);
});

test("in-hours 8 AM 2h job geometry matches the previous 7-based formula", function () {
  const job = jobAt(DAY, 8, 2);
  const slice = visibleJobSlice(job.scheduledStart, job.durationHours, DAY, TZ);
  assert.ok(slice);
  const grid = boardGridRange([job], DAY, TZ, 7, 19);
  assert.equal(grid.gridStart, 7);
  assert.equal(grid.gridEnd, 19);
  const layout = jobBlockLayout(slice, grid.gridStart, PX);
  assert.equal(layout.left, (8 - 7) * PX + 2);
  assert.equal(layout.width, 2 * PX - 4);
  assert.equal(layout.left, oldClampedLeft(8, 7, PX));
  const laid = layoutJobOnBoard(job, DAY, TZ, grid.gridStart, PX);
  assert.ok(laid);
  assert.equal(laid.left, layout.left);
  assert.equal(laid.width, layout.width);
});

test("empty job list keeps the 7–19 working-hours grid", function () {
  const grid = boardGridRange([], DAY, TZ, 7, 19);
  assert.deepEqual(grid, { gridStart: 7, gridEnd: 19 });
});

test("withDayDefaults missing row matches a 7–19 NY board range", function () {
  const settings = withDayDefaults(null);
  const job = jobAt(DAY, 8, 2, settings.timezone);
  const grid = boardGridRange([job], DAY, settings.timezone, settings.dayStartHour, settings.dayEndHour);
  assert.equal(settings.timezone, "America/New_York");
  assert.equal(grid.gridStart, 7);
  assert.equal(grid.gridEnd, 19);
});

test("TechRow no longer clamps startHour into the first working column", function () {
  const src = readFileSync(join(repoRoot, "app/components/service/dispatch/TechRow.tsx"), "utf8");
  assert.doesNotMatch(src, /Math\.max\(\s*job\.startHour/);
  assert.match(src, /layoutJobOnBoard/);
});

test("BoardGrid and DispatchBoardClient use boardGridRange", function () {
  const gridSrc = readFileSync(join(repoRoot, "app/components/service/dispatch/BoardGrid.tsx"), "utf8");
  const clientSrc = readFileSync(join(repoRoot, "app/components/service/dispatch/DispatchBoardClient.tsx"), "utf8");
  const blockSrc = readFileSync(join(repoRoot, "app/components/service/dispatch/JobBlock.tsx"), "utf8");
  assert.match(gridSrc, /workingHoursBand/);
  assert.match(gridSrc, /grid\.gridStart/);
  assert.match(clientSrc, /boardGridRange/);
  assert.match(clientSrc, /grid\.gridStart/);
  assert.match(blockSrc, /formatHour\(displayStartHour\)/);
  assert.doesNotMatch(blockSrc, /formatHour\(job\.startHour\)/);
});

test("layoutJobOnBoard origin is gridStart, not dayStart", function () {
  const job = jobAt(DAY, 1, 2);
  const grid = boardGridRange([job], DAY, TZ, 7, 19);
  const fromGrid = layoutJobOnBoard(job, DAY, TZ, grid.gridStart, PX);
  const fromDayStart = layoutJobOnBoard(job, DAY, TZ, 7, PX);
  assert.ok(fromGrid);
  assert.ok(fromDayStart);
  assert.equal(grid.gridStart, 1);
  assert.equal(fromGrid.left, 2);
  assert.notEqual(fromGrid.left, fromDayStart.left);
  assert.equal(fromDayStart.left, (1 - 7) * PX + 2);
});

test("workingHoursBand origin is gridStart and width is the working-hours span", function () {
  const widened = workingHoursBand(7, 19, 1, PX);
  assert.equal(widened.left, (7 - 1) * PX);
  assert.equal(widened.width, (19 - 7) * PX);
  const unexpanded = workingHoursBand(7, 19, 7, PX);
  assert.equal(unexpanded.left, 0);
  assert.equal(unexpanded.width, 12 * PX);
  assert.notEqual(widened.left, 0);
  assert.notEqual(widened.width, (19 - 1) * PX);
});

test("06:30 and 21:30 widen the grid to whole hours and place at the right px", function () {
  const early = jobAt(DAY, 6.5, 1);
  const late = jobAt(DAY, 21.5, 1);
  const grid = boardGridRange([early, late], DAY, TZ, 7, 19);
  assert.equal(grid.gridStart, 6);
  assert.equal(grid.gridEnd, 23);
  const earlyBox = layoutJobOnBoard(early, DAY, TZ, grid.gridStart, PX);
  assert.ok(earlyBox);
  assert.equal(earlyBox.slice.startHour, 6.5);
  assert.equal(earlyBox.slice.endHour, 7.5);
  assert.equal(earlyBox.left, (6.5 - 6) * PX + 2);
  assert.equal(earlyBox.width, 1 * PX - 4);
  const lateBox = layoutJobOnBoard(late, DAY, TZ, grid.gridStart, PX);
  assert.ok(lateBox);
  assert.equal(lateBox.slice.startHour, 21.5);
  assert.equal(lateBox.slice.endHour, 22.5);
  assert.equal(lateBox.left, (21.5 - 6) * PX + 2);
  assert.equal(lateBox.width, 1 * PX - 4);
});

test("exact-midnight start and end produce no continues markers", function () {
  const fromMidnight = jobAt(DAY, 0, 2);
  const startSlice = visibleJobSlice(fromMidnight.scheduledStart, 2, DAY, TZ);
  assert.ok(startSlice);
  assert.equal(startSlice.startHour, 0);
  assert.equal(startSlice.endHour, 2);
  assert.equal(startSlice.continuesBefore, false);
  assert.equal(startSlice.continuesAfter, false);

  const endsMidnight = jobAt(DAY, 22, 2);
  const endSlice = visibleJobSlice(endsMidnight.scheduledStart, 2, DAY, TZ);
  assert.ok(endSlice);
  assert.equal(endSlice.startHour, 22);
  assert.equal(endSlice.endHour, 24);
  assert.equal(endSlice.continuesBefore, false);
  assert.equal(endSlice.continuesAfter, false);
});

test("initialScrollLeft puts the working band at the timeline left", function () {
  assert.equal(initialScrollLeft(1, 7, PX), 6 * PX);
  assert.equal(initialScrollLeft(7, 7, PX), 0);
  assert.equal(initialScrollLeft(6, 7, PX), 1 * PX);
  const settings = withDayDefaults(null);
  const inHours = jobAt(DAY, 8, 2, settings.timezone);
  const grid = boardGridRange([inHours], DAY, settings.timezone, settings.dayStartHour, settings.dayEndHour);
  assert.equal(initialScrollLeft(grid.gridStart, settings.dayStartHour, PX), 0);
});

test("before/after hour cues count assigned jobs and format header hours", function () {
  const early = jobAt(DAY, 1, 2);
  const one = beforeHoursCue([early], DAY, TZ, 7);
  assert.ok(one);
  assert.equal(one.count, 1);
  assert.equal(offHoursCueLabel("before", one.count, 7), "← 1 job before 7 AM");
  assert.equal(offHoursCueLabel("before", one.count, 7, true), "← 1 earlier");

  const twoEarly = beforeHoursCue([jobAt(DAY, 1, 1), jobAt(DAY, 5, 1)], DAY, TZ, 7);
  assert.ok(twoEarly);
  assert.equal(twoEarly.count, 2);
  assert.equal(offHoursCueLabel("before", twoEarly.count, 7), "← 2 jobs before 7 AM");

  const late = afterHoursCue([jobAt(DAY, 21, 2)], DAY, TZ, 19);
  assert.ok(late);
  assert.equal(late.count, 1);
  assert.equal(offHoursCueLabel("after", late.count, 19), "1 job after 7 PM →");
  assert.equal(offHoursCueLabel("after", late.count, 19, true), "1 later →");

  const midnight = zonedHourToInstant(DAY, 22, TZ);
  const day1 = afterHoursCue(
    [{ scheduledStart: midnight.toISOString(), durationHours: 4, startHour: 22 }],
    DAY,
    TZ,
    19
  );
  assert.ok(day1);
  assert.equal(day1.count, 1);
  assert.equal(day1.targetEndHour, 24);

  const inside = beforeHoursCue([jobAt(DAY, 8, 2)], DAY, TZ, 7);
  const insideAfter = afterHoursCue([jobAt(DAY, 8, 2)], DAY, TZ, 19);
  assert.equal(inside, null);
  assert.equal(insideAfter, null);

  assert.equal(offHoursCueRevealed("before", 6 * PX, 0), true);
  assert.equal(offHoursCueRevealed("before", 0, 0), false);
  assert.equal(offHoursCueRevealed("after", 0, 10 * PX), true);
  assert.equal(offHoursCueRevealed("after", 10 * PX, 10 * PX), false);
});

test("BoardGrid sets scrollLeft from initialScrollLeft in an effect keyed on date", function () {
  const src = readFileSync(join(repoRoot, "app/components/service/dispatch/BoardGrid.tsx"), "utf8");
  assert.match(src, /el\.scrollLeft\s*=\s*initialScrollLeft\(grid\.gridStart,\s*board\.dayStartHour,\s*pxPerHour\);/);
  assert.match(src, /useEffect/);
  assert.match(src, /\[\s*board\.date,/);
  assert.match(src, /grid\.gridStart/);
  assert.match(src, /data-svc-board-scroll/);
  assert.match(src, /data-svc-offhours-cue="before"/);
  assert.match(src, /data-svc-offhours-cue="after"/);
  assert.match(src, /behavior:\s*"smooth"/);
  assert.doesNotMatch(src, /el\.scrollLeft\s*=\s*initialScrollLeft\([^;]*smooth/);
});

test("TechRow and BoardGrid pass gridStart into layoutJobOnBoard and workingHoursBand", function () {
  const techSrc = readFileSync(join(repoRoot, "app/components/service/dispatch/TechRow.tsx"), "utf8");
  const gridSrc = readFileSync(join(repoRoot, "app/components/service/dispatch/BoardGrid.tsx"), "utf8");
  assert.match(techSrc, /layoutJobOnBoard\(\s*job,\s*dateYmd,\s*timezone,\s*gridStart\s*,/);
  assert.match(techSrc, /workingHoursBand\(\s*dayStart,\s*dayEnd,\s*gridStart\s*,/);
  assert.match(gridSrc, /workingHoursBand\(\s*board\.dayStartHour,\s*board\.dayEndHour,\s*grid\.gridStart\s*,/);
  assert.match(gridSrc, /gridStart=\{grid\.gridStart\}/);
  assert.doesNotMatch(techSrc, /layoutJobOnBoard\(\s*job,\s*dateYmd,\s*timezone,\s*dayStart\s*,/);
  assert.doesNotMatch(techSrc, /workingHoursBand\(\s*dayStart,\s*dayEnd,\s*dayStart\s*,/);
  assert.doesNotMatch(gridSrc, /gridStart=\{board\.dayStartHour\}/);
  assert.doesNotMatch(gridSrc, /workingHoursBand\(\s*board\.dayStartHour,\s*board\.dayEndHour,\s*board\.dayStartHour\s*,/);
});
