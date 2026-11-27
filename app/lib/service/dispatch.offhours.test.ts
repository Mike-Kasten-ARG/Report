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
  layoutJobOnBoard,
  visibleJobSlice,
  withDayDefaults,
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

test("cross-midnight 22:00 + 4h clips to 22:00–24:00 and 00:00–02:00", function () {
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

test("in-hours 8 AM 2h job matches the previous 7-based placement", function () {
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
