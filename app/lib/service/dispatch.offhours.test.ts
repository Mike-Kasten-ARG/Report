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
  boardScrollViewKey,
  COMPACT_PX_PER_HOUR,
  cueJobSelector,
  cueScrollBehavior,
  formatHour,
  hourColumnIndex,
  hourColumns,
  initialScrollLeft,
  jobBlockLayout,
  jobsOnDrawnTechs,
  layoutJobOnBoard,
  offHoursCueAriaLabel,
  offHoursCueLabel,
  offHoursCuePlainText,
  offHoursCueRevealed,
  offHoursCueStripMounted,
  resolveCueFocusTarget,
  scrollLeftToHour,
  scrollLeftToShowEnd,
  shouldApplyInitialScroll,
  sliceIntersectsWorkingBand,
  TECH_COL_PX,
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

test("day-2 clip of 22:00+4h is 00:00–02:00 continuesBefore (spill-in tail)", function () {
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
  assert.match(clientSrc, /boardJobsForGrid/);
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

test("boardInitialScrollLeft opens early-only days at 0 and mixed days at the band", function () {
  const onlyEarly = jobAt(DAY, 5, 1);
  const earlyGrid = boardGridRange([onlyEarly], DAY, TZ, 7, 19);
  assert.equal(earlyGrid.gridStart, 5);
  assert.equal(boardInitialScrollLeft([onlyEarly], DAY, TZ, earlyGrid.gridStart, 7, 19, PX), 0);
  assert.notEqual(initialScrollLeft(earlyGrid.gridStart, 7, PX), 0);

  const mixed = [jobAt(DAY, 1, 2), jobAt(DAY, 8, 2)];
  const mixedGrid = boardGridRange(mixed, DAY, TZ, 7, 19);
  assert.equal(mixedGrid.gridStart, 1);
  assert.equal(boardInitialScrollLeft(mixed, DAY, TZ, mixedGrid.gridStart, 7, 19, PX), 6 * PX);

  assert.equal(sliceIntersectsWorkingBand(19, 21, 7, 19), false);
  assert.equal(sliceIntersectsWorkingBand(6, 7, 7, 19), false);
  assert.equal(sliceIntersectsWorkingBand(7, 9, 7, 19), true);
  const startsAtEnd = jobAt(DAY, 19, 2);
  const startsAtEndGrid = boardGridRange([startsAtEnd], DAY, TZ, 7, 19);
  assert.equal(boardInitialScrollLeft([startsAtEnd], DAY, TZ, startsAtEndGrid.gridStart, 7, 19, PX), 0);
  const sixToSeven = jobAt(DAY, 6, 1);
  const sixGrid = boardGridRange([sixToSeven], DAY, TZ, 7, 19);
  assert.equal(sixGrid.gridStart, 6);
  assert.equal(boardInitialScrollLeft([sixToSeven], DAY, TZ, sixGrid.gridStart, 7, 19, PX), 0);
  assert.notEqual(initialScrollLeft(sixGrid.gridStart, 7, PX), 0);
});

test("shouldApplyInitialScroll keeps same-day refetch and resets on date change", function () {
  const day27 = boardScrollViewKey(DAY, 1, PX);
  const refetch = boardScrollViewKey(DAY, 1, PX);
  const day28 = boardScrollViewKey("2026-11-28", 7, PX);
  assert.equal(shouldApplyInitialScroll(null, day27), true);
  assert.equal(shouldApplyInitialScroll(day27, refetch), false);
  assert.equal(shouldApplyInitialScroll(day27, day28), true);
  assert.equal(day27, DAY + "|1|" + PX);
});

test("before/after hour cues count assigned jobs and format header hours", function () {
  const early = jobAt(DAY, 1, 2);
  const one = beforeHoursCue([early], DAY, TZ, 7);
  assert.ok(one);
  assert.equal(one.count, 1);
  assert.equal(offHoursCueLabel("before", one.count, 7), "← 1 job before 7 AM");
  assert.equal(offHoursCueLabel("before", one.count, 7, true), "← 1 earlier");
  assert.equal(offHoursCuePlainText("before", one.count, 7, true), "1 earlier");
  assert.equal(offHoursCueAriaLabel("before", one.count, 7), "1 earlier, 1 job before 7 AM");
  assert.ok(offHoursCueAriaLabel("before", one.count, 7).indexOf("1 earlier") === 0);
  assert.ok(offHoursCueAriaLabel("before", one.count, 7).indexOf("1 job before 7 AM") >= 0);

  const twoEarly = beforeHoursCue(
    [
      { ...jobAt(DAY, 5, 1), id: "late-early" },
      { ...jobAt(DAY, 1, 1), id: "earliest" },
    ],
    DAY,
    TZ,
    7
  );
  assert.ok(twoEarly);
  assert.equal(twoEarly.count, 2);
  assert.equal(twoEarly.targetStartHour, 1);
  assert.equal(twoEarly.targetJobId, "earliest");
  assert.notEqual(twoEarly.targetJobId, "late-early");
  assert.equal(offHoursCueLabel("before", twoEarly.count, 7), "← 2 jobs before 7 AM");

  const twoLate = afterHoursCue(
    [
      { ...jobAt(DAY, 22, 1), id: "later-start" },
      { ...jobAt(DAY, 21, 3), id: "long-end" },
    ],
    DAY,
    TZ,
    19
  );
  assert.ok(twoLate);
  assert.equal(twoLate.count, 2);
  assert.equal(twoLate.targetEndHour, 24);
  assert.equal(twoLate.targetJobId, "long-end");
  assert.notEqual(twoLate.targetJobId, "later-start");

  const late = afterHoursCue([{ ...jobAt(DAY, 21, 2), id: "nine-pm" }], DAY, TZ, 19);
  assert.ok(late);
  assert.equal(late.count, 1);
  assert.equal(late.targetJobId, "nine-pm");
  assert.equal(offHoursCueLabel("after", late.count, 19), "1 job after 7 PM →");
  assert.equal(offHoursCueLabel("after", late.count, 19, true), "1 later →");
  assert.equal(offHoursCueAriaLabel("after", late.count, 19), "1 later, 1 job after 7 PM");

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

  assert.equal(beforeHoursCue([jobAt(DAY, 7, 2)], DAY, TZ, 7), null);
  assert.equal(afterHoursCue([jobAt(DAY, 17, 2)], DAY, TZ, 19), null);

  assert.equal(offHoursCueRevealed("before", 6 * PX, 0), true);
  assert.equal(offHoursCueRevealed("before", 0, 0), false);
  assert.equal(offHoursCueRevealed("after", 0, 10 * PX), true);
  assert.equal(offHoursCueRevealed("after", 10 * PX, 10 * PX), false);
});

test("scrollLeftToHour clamps below the grid and scrollLeftToShowEnd includes the tech column", function () {
  assert.equal(scrollLeftToHour(7, 1, PX), 6 * PX);
  assert.equal(scrollLeftToHour(0, 5, PX), 0);
  assert.equal(scrollLeftToHour(4, 5, PX), 0);
  const withTech = scrollLeftToShowEnd(23, 7, PX, 400, TECH_COL_PX);
  const missingTech = scrollLeftToShowEnd(23, 7, PX, 400, 0);
  assert.equal(withTech, TECH_COL_PX + (23 - 7) * PX - 400);
  assert.equal(TECH_COL_PX, 190);
  assert.equal(withTech - missingTech, TECH_COL_PX);
  assert.notEqual(withTech, missingTech);
});

test("jobsOnDrawnTechs drops jobs whose tech is not on the board", function () {
  const jobs = [
    { ...jobAt(DAY, 1, 1), id: "drawn", technicianId: "tech-a" },
    { ...jobAt(DAY, 5, 1), id: "inactive", technicianId: "tech-gone" },
  ];
  const drawn = jobsOnDrawnTechs(jobs, [{ id: "tech-a" }]);
  assert.equal(drawn.length, 1);
  assert.equal(drawn[0].id, "drawn");
  const cue = beforeHoursCue(drawn, DAY, TZ, 7);
  assert.ok(cue);
  assert.equal(cue.count, 1);
});

test("cue click focuses the target job block, not body", function () {
  const focused: Array<{ who: string; opts: { preventScroll?: boolean } | undefined }> = [];
  const job = {
    focus: function (opts?: { preventScroll?: boolean }) {
      focused.push({ who: "job", opts: opts });
    },
  };
  const scroller = {
    querySelector: function (sel: string) {
      return sel === cueJobSelector("j-early") ? job : null;
    },
    focus: function (opts?: { preventScroll?: boolean }) {
      focused.push({ who: "scroller", opts: opts });
    },
  };
  resolveCueFocusTarget(scroller, "j-early").focus({ preventScroll: true });
  assert.equal(focused.length, 1);
  assert.equal(focused[0].who, "job");
  assert.equal(focused[0].opts && focused[0].opts.preventScroll, true);
  focused.length = 0;
  resolveCueFocusTarget(scroller, "missing").focus({ preventScroll: true });
  assert.equal(focused[0].who, "scroller");
  assert.equal(cueScrollBehavior(true), "auto");
  assert.equal(cueScrollBehavior(false), "smooth");
});

test("BoardGrid applies opening scroll via shouldApplyInitialScroll and a view-key ref", function () {
  const src = readFileSync(join(repoRoot, "app/components/service/dispatch/BoardGrid.tsx"), "utf8");
  const blockSrc = readFileSync(join(repoRoot, "app/components/service/dispatch/JobBlock.tsx"), "utf8");
  const css = readFileSync(join(repoRoot, "app/components/service/jobs/serviceJobs.css"), "utf8");
  assert.match(src, /shouldApplyInitialScroll\(appliedViewKeyRef\.current,\s*viewKey\)/);
  assert.match(src, /el\.scrollLeft\s*=\s*boardInitialScrollLeft\(/);
  assert.match(src, /boardScrollViewKey\(/);
  assert.match(src, /appliedViewKeyRef/);
  assert.doesNotMatch(src, /el\.scrollLeft\s*=\s*initialScrollLeft\(/);
  assert.match(src, /jobsOnDrawnTechs/);
  assert.match(src, /data-svc-board-scroll/);
  assert.match(src, /offHoursCueStripMounted/);
  assert.doesNotMatch(src, /\{before \|\| after \?/);
  assert.match(src, /data-svc-offhours-cue="before"/);
  assert.match(src, /data-svc-offhours-cue="after"/);
  assert.match(src, /tabIndex=\{-1\}/);
  assert.match(src, /resolveCueFocusTarget\(el,\s*before\.targetJobId\)\.focus\(\{\s*preventScroll:\s*true\s*\}\)/);
  assert.match(src, /resolveCueFocusTarget\(el,\s*after\.targetJobId\)\.focus\(\{\s*preventScroll:\s*true\s*\}\)/);
  assert.match(src, /ResizeObserver/);
  assert.match(src, /requestAnimationFrame/);
  assert.match(src, /prefers-reduced-motion: reduce/);
  assert.match(src, /aria-hidden="true"/);
  assert.match(blockSrc, /data-job-id=\{job\.id\}/);
  assert.match(blockSrc, /data-svc-spillin=\{spillIn \? "true" : undefined\}/);
  assert.match(css, /@media \(max-width: 640px\)/);
  assert.match(css, /\.svc-offhours-cue:focus-visible/);
  assert.match(css, /outline:\s*2px solid var\(--m-text-hex, #102033\)/);
  const stripIdx = src.indexOf('data-svc-offhours-cue-strip="true"');
  const scrollIdx = src.indexOf('data-svc-board-scroll="true"');
  const beforeIdx = src.indexOf('data-svc-offhours-cue="before"');
  const afterIdx = src.indexOf('data-svc-offhours-cue="after"');
  assert.ok(stripIdx >= 0, "cue strip marker");
  assert.ok(stripIdx < scrollIdx, "cue strip is above the scroller");
  assert.ok(beforeIdx > stripIdx && beforeIdx < scrollIdx, "before cue is in the strip, not the grid");
  assert.ok(afterIdx > stripIdx && afterIdx < scrollIdx, "after cue is in the strip, not the grid");
  assert.match(css, /\.svc-offhours-cue-strip \{/);
  assert.match(css, /min-height:\s*40px/);
  assert.match(css, /\.svc-offhours-cue \{\s*[^}]*position:\s*static/);
  assert.doesNotMatch(css, /\.svc-offhours-cue \{\s*[^}]*position:\s*absolute/);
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

test("after-cue for a spill-in tail past the band describes later work, not previous day", function () {
  const spill = { ...jobAt("2026-12-04", 20, 24, "America/New_York"), id: "tail-past-band" };
  const cue = afterHoursCue([], "2026-12-05", TZ, 19, [spill]);
  assert.ok(cue);
  assert.equal(cue.count, 0);
  assert.equal(cue.spillInCount, 1);
  assert.ok(cue.targetEndHour > 19);
  assert.equal(offHoursCuePlainText("after", cue.count, 19), "Continues after 7 PM");
  assert.equal(offHoursCuePlainText("after", cue.count, 19, true), "later");
  assert.equal(offHoursCueLabel("after", cue.count, 19), "Continues after 7 PM →");
  assert.equal(offHoursCueLabel("after", cue.count, 19, true), "later →");
  assert.equal(offHoursCueAriaLabel("after", cue.count, 19), "later, Continues after 7 PM");
  assert.equal(offHoursCuePlainText("before", 0, 7), "continued from previous day");
  assert.equal(offHoursCueLabel("before", 0, 7), "← continued from previous day");
});

test("cue strip stays reserved all day from before||after, even after buttons hide", function () {
  assert.equal(offHoursCueStripMounted(false, false), false);
  assert.equal(offHoursCueStripMounted(true, false), true);
  assert.equal(offHoursCueStripMounted(false, true), true);
  assert.equal(offHoursCueStripMounted(true, true), true);

  const src = readFileSync(join(repoRoot, "app/components/service/dispatch/BoardGrid.tsx"), "utf8");
  assert.match(src, /offHoursCueStripMounted\(\!\!before,\s*\!\!after\)/);
  assert.doesNotMatch(
    src,
    /offHoursCueStripMounted\(\!\!\(showBeforeCue && before\),\s*\!\!\(showAfterCue && after\)\)/
  );

  const stripStart = src.indexOf('data-svc-offhours-cue-strip="true"');
  const stripEnd = src.indexOf('data-svc-board-scroll="true"');
  assert.ok(stripStart >= 0 && stripEnd > stripStart, "cue strip wraps both slots");
  const strip = src.slice(stripStart, stripEnd);
  const slots = strip.match(/svc-offhours-cue-slot/g);
  assert.equal(slots && slots.length, 2);
  assert.match(strip, /showBeforeCue && before \?/);
  assert.match(strip, /showAfterCue && after \?/);
  assert.match(strip, /className="svc-offhours-cue-slot"/);

  const inHours = jobAt(DAY, 8, 2);
  assert.equal(beforeHoursCue([inHours], DAY, TZ, 7), null);
  assert.equal(afterHoursCue([inHours], DAY, TZ, 19), null);
  assert.equal(offHoursCueStripMounted(false, false), false);
});

test("fractional working hours round the grid outward so columns match the lane", function () {
  const job = jobAt(DAY, 1, 2);
  const grid = boardGridRange([job], DAY, TZ, 7.5, 18.5);
  assert.equal(grid.gridStart, 1);
  assert.equal(grid.gridEnd, 19);
  const hours = hourColumns(grid.gridStart, grid.gridEnd);
  assert.equal(hours.length, 18);
  assert.equal(hours[0], 1);
  assert.equal(hours[hours.length - 1], 18);
  assert.equal(grid.gridEnd - grid.gridStart, hours.length);
  const unroundedLane = 18.5 - 1;
  assert.notEqual(unroundedLane, hours.length);
  const empty = boardGridRange([], DAY, TZ, 7.5, 18.5);
  assert.equal(empty.gridStart, 7);
  assert.equal(empty.gridEnd, 19);
  const emptyHours = hourColumns(empty.gridStart, empty.gridEnd);
  assert.equal(emptyHours.length, 12);
  assert.equal(empty.gridEnd - empty.gridStart, emptyHours.length);
  const band = workingHoursBand(7.5, 18.5, empty.gridStart, PX);
  assert.equal(band.left, 0.5 * PX);
  assert.equal(band.width, 11 * PX);
});

test("duration <= 0 still lays out at the 8px minimum block width", function () {
  const zero = jobAt(DAY, 8, 0);
  const slice = visibleJobSlice(zero.scheduledStart, 0, DAY, TZ);
  assert.ok(slice);
  assert.equal(slice.startHour, 8);
  assert.equal(slice.endHour, 8);
  const box = jobBlockLayout(slice, 7, PX);
  assert.equal(box.width, 8);
  const laid = layoutJobOnBoard(zero, DAY, TZ, 7, PX);
  assert.ok(laid);
  assert.equal(laid.width, 8);
  const neg = visibleJobSlice(jobAt(DAY, 10, -1).scheduledStart, -1, DAY, TZ);
  assert.ok(neg);
  assert.equal(jobBlockLayout(neg, 7, PX).width, 8);
  const blockSrc = readFileSync(join(repoRoot, "app/components/service/dispatch/JobBlock.tsx"), "utf8");
  assert.match(blockSrc, /Math\.max\(width,\s*8\)/);
});

test("UnassignedPanel offers start times from the job duration, not a 1h default", function () {
  const src = readFileSync(join(repoRoot, "app/components/service/dispatch/UnassignedPanel.tsx"), "utf8");
  assert.match(src, /startTimeOptions\(board\.dayStartHour,\s*board\.dayEndHour,\s*job\.durationHours\)/);
  assert.doesNotMatch(src, /startTimeOptions\([^)]*,\s*1\s*\)/);
});
