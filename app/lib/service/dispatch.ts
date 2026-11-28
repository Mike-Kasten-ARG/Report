/**
 * Pure dispatch-board math (Part C). Snap/clamp/drop, off-hours grid widening
 * (no clamping into the first/last working hour), DST-safe zoned datetimes
 * via Intl (no extra deps), overlap detection. Results must not depend on process.env.TZ.
 */

import type { JobStatus } from "./types";

export const DEFAULT_TIMEZONE = "America/New_York";
export const DEFAULT_DAY_START_HOUR = 7;
export const DEFAULT_DAY_END_HOUR = 19;
export const COMPACT_PX_PER_HOUR = 64;
export const COMFORTABLE_PX_PER_HOUR = 84;
export const BOARD_ROW_COMPACT = 52;
export const BOARD_ROW_COMFORTABLE = 76;
export const TECH_COL_PX = 190;
/** Look back this far when detecting overlaps that cross midnight. Matches max job duration. */
export const OVERLAP_LOOKBACK_HOURS = 8;

const DATE_YMD_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Calendar day that survives addDays(d, 0) (rejects 2026-02-31 / 2026-13-45). */
export function isValidYmd(value: string): boolean {
  if (!DATE_YMD_RE.test(value)) return false;
  return addDays(value, 0) === value;
}

/** Same rule as A's normalizeServiceTimezone; local so C typechecks before calendar.ts merges. */
export function safeTimezone(value: unknown): string {
  const tz = String(value == null ? "" : value).trim();
  if (!tz) return DEFAULT_TIMEZONE;
  try {
    Intl.DateTimeFormat("en-US", { timeZone: tz }).format(new Date(0));
    return tz;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

export function snapHalfHour(hour: number): number {
  return Math.round(hour * 2) / 2;
}

export function clampStart(hour: number, duration: number, dayStart: number, dayEnd: number): number {
  const maxStart = dayEnd - duration;
  let h = hour;
  if (h < dayStart) h = dayStart;
  if (h > maxStart) h = maxStart;
  if (h < dayStart) h = dayStart;
  return h;
}

/**
 * Prototype: laneOrigin + round(((clientX − laneLeft − grab) / px) * 2) / 2, then clamp
 * to working hours. `laneStartHour` is the hour at the lane's left edge (the possibly
 * widened grid); omit it to keep the origin at `dayStart`.
 */
export function dropToStartHour(
  clientX: number,
  laneLeft: number,
  grabOffset: number,
  pxPerHour: number,
  dayStart: number,
  duration: number,
  dayEnd: number,
  laneStartHour?: number
): number {
  const origin = laneStartHour == null ? dayStart : laneStartHour;
  const raw = origin + Math.round(((clientX - laneLeft - grabOffset) / pxPerHour) * 2) / 2;
  return clampStart(raw, duration, dayStart, dayEnd);
}

export function startTimeOptions(dayStart: number, dayEnd: number, duration: number): number[] {
  const dur = Number(duration);
  const span = Number.isFinite(dur) && dur > 0 ? dur : 0;
  const last = dayEnd - span;
  const out: number[] = [];
  for (let h = dayStart; h <= last + 1e-9; h += 0.5) {
    out.push(Math.round(h * 2) / 2);
  }
  return out;
}

/**
 * Working band is the half-open interval [dayStart, dayEnd). Off-hours /
 * overnight starts (before dayStart or at/after dayEnd) skip the day-end cap
 * so #671 after-hours jobs and #673 spill-ins stay assignable.
 */
export function isInWorkingBand(startHour: number, dayStart: number, dayEnd: number): boolean {
  return startHour >= dayStart && startHour < dayEnd;
}

/** Same rule as startTimeOptions: last legal start is dayEnd - duration, inclusive. */
export function startOverrunsDayEnd(startHour: number, durationHours: number, dayEndHour: number): boolean {
  return startHour + durationHours > dayEndHour;
}

export function startPastDayEndMessage(durationHours: number, dayEndHour: number): string {
  const last = dayEndHour - durationHours;
  const endLabel = formatHourHeader(dayEndHour);
  if (last >= 0 && last < 24) {
    return (
      "This job would run past the end of the day (" +
      endLabel +
      "). Pick a start at or before " +
      formatHourHeader(last) +
      "."
    );
  }
  return "This job would run past the end of the day (" + endLabel + ").";
}

export function formatHourHeader(hour: number): string {
  return formatHour(hour).replace(":00 ", " ");
}

export function formatHour(hour: number): string {
  let h = Math.floor(hour);
  const minutes = Math.round((hour - h) * 60);
  if (minutes === 60) {
    h += 1;
  }
  const min = minutes === 60 ? 0 : minutes;
  const wrapped = ((h % 24) + 24) % 24;
  const suffix = wrapped >= 12 ? "PM" : "AM";
  const twelve = wrapped % 12 === 0 ? 12 : wrapped % 12;
  return twelve + ":" + String(min).padStart(2, "0") + " " + suffix;
}

export function addDays(ymd: string, n: number): string {
  const parts = ymd.split("-");
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  const utc = Date.UTC(y, m - 1, d + n);
  const dt = new Date(utc);
  return (
    String(dt.getUTCFullYear()) +
    "-" +
    String(dt.getUTCMonth() + 1).padStart(2, "0") +
    "-" +
    String(dt.getUTCDate()).padStart(2, "0")
  );
}

/** Whole calendar days from `fromYmd` to `toYmd` (can be negative). */
export function calendarDaysBetween(fromYmd: string, toYmd: string): number {
  const fromParts = fromYmd.split("-");
  const toParts = toYmd.split("-");
  const fromMs = Date.UTC(Number(fromParts[0]), Number(fromParts[1]) - 1, Number(fromParts[2]));
  const toMs = Date.UTC(Number(toParts[0]), Number(toParts[1]) - 1, Number(toParts[2]));
  return Math.round((toMs - fromMs) / 86400000);
}

function tzParts(date: Date, timeZone: string): Record<string, string> {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone: timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const parts = dtf.formatToParts(date);
  const map: Record<string, string> = {};
  for (let i = 0; i < parts.length; i++) {
    if (parts[i].type !== "literal") map[parts[i].type] = parts[i].value;
  }
  return map;
}

/** Offset of `timeZone` at `date`: (wall-clock-as-UTC) − actual UTC, in ms. */
function tzOffsetMs(date: Date, timeZone: string): number {
  const map = tzParts(date, timeZone);
  let hour = Number(map.hour);
  if (hour === 24) hour = 0;
  const asUtc = Date.UTC(
    Number(map.year),
    Number(map.month) - 1,
    Number(map.day),
    hour,
    Number(map.minute),
    Number(map.second)
  );
  return asUtc - date.getTime();
}

export function localDateInTz(instant: Date | string | number, tz: string): string {
  const date = instant instanceof Date ? instant : new Date(instant);
  const map = tzParts(date, tz);
  return map.year + "-" + map.month + "-" + map.day;
}

/**
 * Instant when the wall clock in `tz` reads `dateYmd` + `hour` (decimal hours).
 * DST-safe: two-pass Intl offset lookup. Does not use the process timezone.
 */
export function zonedHourToInstant(dateYmd: string, hour: number, tz: string): Date {
  const parts = dateYmd.split("-");
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  const hWhole = Math.floor(hour);
  let minutes = Math.round((hour - hWhole) * 60);
  let h = hWhole;
  if (minutes === 60) {
    h += 1;
    minutes = 0;
  }
  const utcGuess = Date.UTC(y, m - 1, d, h, minutes, 0);
  const offset1 = tzOffsetMs(new Date(utcGuess), tz);
  let instant = utcGuess - offset1;
  const offset2 = tzOffsetMs(new Date(instant), tz);
  if (offset1 !== offset2) instant = utcGuess - offset2;
  // Spring-forward gap: 2:30 AM does not exist; shift forward to 3:30 AM daylight time.
  const got = instantToZonedHour(new Date(instant), tz);
  const gotDate = localDateInTz(new Date(instant), tz);
  if (gotDate === dateYmd && got + 1e-9 < hour) {
    instant += (hour - got) * 3600 * 1000;
  }
  return new Date(instant);
}

export function instantToZonedHour(instant: Date | string | number, tz: string): number {
  const date = instant instanceof Date ? instant : new Date(instant);
  const map = tzParts(date, tz);
  let hour = Number(map.hour);
  if (hour === 24) hour = 0;
  const minute = Number(map.minute);
  const second = Number(map.second);
  return hour + minute / 60 + second / 3600;
}

export function dayBoundsUtc(dateYmd: string, tz: string): { start: Date; end: Date } {
  return {
    start: zonedHourToInstant(dateYmd, 0, tz),
    end: zonedHourToInstant(addDays(dateYmd, 1), 0, tz),
  };
}

export type OverlapJob = {
  id: string;
  number?: number;
  technicianId: string | null;
  scheduledStart: string | Date | null;
  durationHours: number;
  status?: JobStatus | string;
};

export type OverlapPair = { jobId: string; withJobId: string };

function jobEndMs(startMs: number, durationHours: number): number {
  return startMs + durationHours * 3600 * 1000;
}

/** Intersecting [start, start+duration). Back-to-back (end == start) is not an overlap. Canceled ignored. Different techs ignored. */
export function findOverlaps(jobs: OverlapJob[]): OverlapPair[] {
  const rows: { id: string; tech: string; start: number; end: number }[] = [];
  for (let i = 0; i < jobs.length; i++) {
    const job = jobs[i];
    if (!job.technicianId || job.status === "canceled") continue;
    if (job.scheduledStart == null) continue;
    const start = job.scheduledStart instanceof Date ? job.scheduledStart.getTime() : new Date(job.scheduledStart).getTime();
    if (!Number.isFinite(start)) continue;
    rows.push({
      id: job.id,
      tech: job.technicianId,
      start: start,
      end: jobEndMs(start, Number(job.durationHours) || 0),
    });
  }
  const pairs: OverlapPair[] = [];
  for (let i = 0; i < rows.length; i++) {
    for (let j = i + 1; j < rows.length; j++) {
      if (rows[i].tech !== rows[j].tech) continue;
      if (rows[i].start < rows[j].end && rows[j].start < rows[i].end) {
        pairs.push({ jobId: rows[i].id, withJobId: rows[j].id });
      }
    }
  }
  return pairs;
}

export function bookedHours(
  jobs: { technicianId: string | null; durationHours: number; status?: string }[],
  techId: string
): number {
  let sum = 0;
  for (let i = 0; i < jobs.length; i++) {
    const job = jobs[i];
    if (job.technicianId !== techId) continue;
    if (job.status === "canceled") continue;
    sum += Number(job.durationHours) || 0;
  }
  return sum;
}

export function parseDateParam(value: string | null | undefined, tz: string, now: Date = new Date()): string {
  if (value && isValidYmd(value)) return value;
  return localDateInTz(now, tz);
}

export function formatLongDate(dateYmd: string, tz: string): string {
  const instant = zonedHourToInstant(dateYmd, 12, tz);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(instant);
}

export function formatClock(instant: Date | string, tz: string): string {
  const date = instant instanceof Date ? instant : new Date(instant);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

/** Today: "3:00 PM". Other days: "Mon Nov 30, 3:00 PM". Unscheduled: "—". */
export function formatJobListTime(iso: string | null | undefined, tz: string, now: Date = new Date()): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const local = localDateInTz(date, tz);
  const today = localDateInTz(now, tz);
  const time = formatClock(date, tz);
  if (local === today) return time;
  const map = tzParts(date, tz);
  const weekday = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short" }).format(date);
  const month = new Intl.DateTimeFormat("en-US", { timeZone: tz, month: "short" }).format(date);
  return weekday + " " + month + " " + Number(map.day) + ", " + time;
}

export function formatArrivalWindow(
  startIso: string | null | undefined,
  durationHours: number,
  arrivalWindowMinutes: number | null | undefined,
  tz: string,
  now: Date = new Date()
): string {
  if (!startIso) return "Not scheduled";
  const date = new Date(startIso);
  if (Number.isNaN(date.getTime())) return "Not scheduled";
  const minutes =
    arrivalWindowMinutes != null && Number.isFinite(arrivalWindowMinutes)
      ? arrivalWindowMinutes
      : Number(durationHours) * 60;
  const end = new Date(date.getTime() + minutes * 60 * 1000);
  const startDay = localDateInTz(date, tz);
  const endDay = localDateInTz(end, tz);
  const days = calendarDaysBetween(startDay, endDay);
  let endLabel = formatClock(end, tz);
  if (days === 1) endLabel += " +1 day";
  else if (days > 1) endLabel += " +" + days + " days";
  const clock = formatClock(date, tz) + " to " + endLabel;
  const today = localDateInTz(now, tz);
  if (startDay === today) return clock;
  const weekday = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short" }).format(date);
  const month = new Intl.DateTimeFormat("en-US", { timeZone: tz, month: "short" }).format(date);
  const map = tzParts(date, tz);
  return weekday + " " + month + " " + Number(map.day) + " · " + clock;
}

export function formatWantedTime(iso: string, tz: string, now: Date = new Date()): string {
  return "Wants " + formatJobListTime(iso, tz, now);
}

export type TenantDaySettings = {
  timezone: string;
  dayStartHour: number;
  dayEndHour: number;
};

export function withDayDefaults(row?: Partial<TenantDaySettings> | null): TenantDaySettings {
  const tz = safeTimezone(row && row.timezone);
  const start = row && Number.isFinite(Number(row.dayStartHour)) ? Number(row.dayStartHour) : DEFAULT_DAY_START_HOUR;
  const end = row && Number.isFinite(Number(row.dayEndHour)) ? Number(row.dayEndHour) : DEFAULT_DAY_END_HOUR;
  return { timezone: tz, dayStartHour: start, dayEndHour: end };
}

export type VisibleJobSlice = {
  startHour: number;
  endHour: number;
  continuesBefore: boolean;
  continuesAfter: boolean;
};

export type BoardGridRange = {
  gridStart: number;
  gridEnd: number;
};

export type BoardLayoutJob = {
  id?: string;
  technicianId?: string | null;
  scheduledStart?: string | Date | null;
  durationHours: number;
  startHour?: number;
};

/**
 * Wall-clock slice of a job on `dateYmd` in `tz`. Clips to local midnight–midnight.
 * Cross-midnight work returns the on-this-day piece (22:00–24:00 / 00:00–02:00).
 * Does not clamp into the tenant working-hours window.
 *
 * Day-2 tails (`continuesBefore`) are painted as display-only spill-in blocks
 * from `loadBoard().spillIns`. They are not in `jobs` and do not affect bookedHours.
 */
export function visibleJobSlice(
  scheduledStart: string | Date | null | undefined,
  durationHours: number,
  dateYmd: string,
  tz: string,
  fallbackStartHour?: number
): VisibleJobSlice | null {
  let start: Date;
  if (scheduledStart == null || scheduledStart === "") {
    if (fallbackStartHour == null || !Number.isFinite(Number(fallbackStartHour))) return null;
    start = zonedHourToInstant(dateYmd, Number(fallbackStartHour), tz);
  } else {
    start = scheduledStart instanceof Date ? scheduledStart : new Date(scheduledStart);
  }
  if (Number.isNaN(start.getTime())) return null;
  const dur = Number(durationHours);
  if (!Number.isFinite(dur)) return null;
  if (dur <= 0) {
    const bounds = dayBoundsUtc(dateYmd, tz);
    const startMs = start.getTime();
    if (startMs < bounds.start.getTime() || startMs >= bounds.end.getTime()) return null;
    const startHour = instantToZonedHour(start, tz);
    return {
      startHour: startHour,
      endHour: startHour,
      continuesBefore: false,
      continuesAfter: false,
    };
  }
  const end = new Date(start.getTime() + dur * 3600 * 1000);
  const bounds = dayBoundsUtc(dateYmd, tz);
  const visStart = Math.max(start.getTime(), bounds.start.getTime());
  const visEnd = Math.min(end.getTime(), bounds.end.getTime());
  if (visStart >= visEnd) return null;
  const startHour = instantToZonedHour(new Date(visStart), tz);
  let endHour = instantToZonedHour(new Date(visEnd), tz);
  if (visEnd >= bounds.end.getTime()) endHour = 24;
  return {
    startHour: startHour,
    endHour: endHour,
    continuesBefore: start.getTime() < bounds.start.getTime(),
    continuesAfter: end.getTime() > bounds.end.getTime(),
  };
}

/**
 * Widen the board to whole hours covering every displayed job, never narrower
 * than the tenant working-hours window. Off-hours jobs extend the range;
 * in-hours-only boards stay at dayStart–dayEnd.
 */
function wholeHourGridOutward(start: number, end: number): BoardGridRange {
  let gridStart = Math.floor(start + 1e-9);
  let gridEnd = Math.ceil(end - 1e-9);
  if (gridStart < 0) gridStart = 0;
  if (gridEnd > 24) gridEnd = 24;
  return { gridStart: gridStart, gridEnd: gridEnd };
}

export function boardGridRange(
  jobs: BoardLayoutJob[],
  dateYmd: string,
  tz: string,
  dayStartHour: number,
  dayEndHour: number
): BoardGridRange {
  const band = wholeHourGridOutward(dayStartHour, dayEndHour);
  let gridStart = band.gridStart;
  let gridEnd = band.gridEnd;
  for (let i = 0; i < jobs.length; i++) {
    const job = jobs[i];
    const slice = visibleJobSlice(job.scheduledStart, job.durationHours, dateYmd, tz, job.startHour);
    if (!slice) continue;
    const s = Math.floor(slice.startHour + 1e-9);
    const e = Math.ceil(slice.endHour - 1e-9);
    if (s < gridStart) gridStart = s;
    if (e > gridEnd) gridEnd = e;
  }
  if (gridStart < 0) gridStart = 0;
  if (gridEnd > 24) gridEnd = 24;
  if (gridEnd <= gridStart) return band;
  return { gridStart: gridStart, gridEnd: gridEnd };
}

/** Jobs plus display-only spill-in tails, for grid range / opening scroll. Empty spillIns returns `jobs`. */
export function boardJobsForGrid<T>(board: { jobs: T[]; spillIns?: T[] | null }): T[] {
  const extra = board.spillIns;
  if (!extra || extra.length === 0) return board.jobs;
  return board.jobs.concat(extra);
}

/** True when the job started before local midnight on `dateYmd` and is still running after it. */
export function isSpillInOnDay(
  scheduledStart: string | Date | null | undefined,
  durationHours: number,
  dateYmd: string,
  tz: string
): boolean {
  const slice = visibleJobSlice(scheduledStart, durationHours, dateYmd, tz);
  return !!(slice && slice.continuesBefore);
}

export function formatShortMonthDay(dateYmd: string, tz: string): string {
  const instant = zonedHourToInstant(dateYmd, 12, tz);
  return new Intl.DateTimeFormat("en-US", { timeZone: tz, month: "short", day: "numeric" }).format(instant);
}

/** Accessible name for a display-only spill-in tail, e.g. "Job #1060 Alvarez, continued from Nov 26, until 2:00 AM". */
export function spillInAriaLabel(
  jobNumber: number,
  customerLastName: string,
  previousDateYmd: string,
  untilHour: number,
  tz: string
): string {
  const who = customerLastName ? " " + customerLastName : "";
  return (
    "Job #" +
    jobNumber +
    who +
    ", continued from " +
    formatShortMonthDay(previousDateYmd, tz) +
    ", until " +
    formatHour(untilHour)
  );
}

export function hourColumns(gridStart: number, gridEnd: number): number[] {
  const start = Math.floor(gridStart + 1e-9);
  const end = Math.ceil(gridEnd - 1e-9);
  const hours: number[] = [];
  for (let h = start; h < end; h += 1) hours.push(h);
  return hours;
}

/** Hour-column index of `hour` on a grid whose first column is `gridStart`. */
export function hourColumnIndex(hour: number, gridStart: number): number {
  return Math.floor(hour + 1e-9) - gridStart;
}

export function jobBlockLayout(
  slice: VisibleJobSlice,
  gridStart: number,
  pxPerHour: number
): { left: number; width: number } {
  const left = (slice.startHour - gridStart) * pxPerHour + 2;
  const width = (slice.endHour - slice.startHour) * pxPerHour - 4;
  return { left: left, width: Math.max(width, 8) };
}

export function workingHoursBand(
  dayStartHour: number,
  dayEndHour: number,
  gridStart: number,
  pxPerHour: number
): { left: number; width: number } {
  return {
    left: (dayStartHour - gridStart) * pxPerHour,
    width: (dayEndHour - dayStartHour) * pxPerHour,
  };
}

export function layoutJobOnBoard(
  job: BoardLayoutJob,
  dateYmd: string,
  tz: string,
  gridStart: number,
  pxPerHour: number
): { slice: VisibleJobSlice; left: number; width: number } | null {
  const slice = visibleJobSlice(job.scheduledStart, job.durationHours, dateYmd, tz, job.startHour);
  if (!slice) return null;
  const box = jobBlockLayout(slice, gridStart, pxPerHour);
  return { slice: slice, left: box.left, width: box.width };
}

/** Pixels to scroll so the working-hours band starts at the left of the timeline. 0 when the grid already starts at the band. */
export function initialScrollLeft(gridStart: number, dayStartHour: number, pxPerHour: number): number {
  if (dayStartHour <= gridStart) return 0;
  return (dayStartHour - gridStart) * pxPerHour;
}

/** View key for applying the opening scroll; same-day refetches keep the same key. */
export function boardScrollViewKey(date: string, gridStart: number, pxPerHour: number): string {
  return date + "|" + String(gridStart) + "|" + String(pxPerHour);
}

export function shouldApplyInitialScroll(prevKey: string | null, nextKey: string): boolean {
  return prevKey !== nextKey;
}

/** True when the slice overlaps the open interval [dayStart, dayEnd). Exact 19:00 starts and 07:00 ends are out. */
export function sliceIntersectsWorkingBand(
  startHour: number,
  endHour: number,
  dayStartHour: number,
  dayEndHour: number
): boolean {
  return startHour < dayEndHour && endHour > dayStartHour;
}

/** Opening scroll. Early-only days (no slice inside the working band) stay at 0. */
export function boardInitialScrollLeft(
  jobs: BoardLayoutJob[],
  dateYmd: string,
  tz: string,
  gridStart: number,
  dayStartHour: number,
  dayEndHour: number,
  pxPerHour: number
): number {
  let inBand = false;
  for (let i = 0; i < jobs.length; i++) {
    const job = jobs[i];
    const slice = visibleJobSlice(job.scheduledStart, job.durationHours, dateYmd, tz, job.startHour);
    if (!slice) continue;
    if (sliceIntersectsWorkingBand(slice.startHour, slice.endHour, dayStartHour, dayEndHour)) {
      inBand = true;
      break;
    }
  }
  if (!inBand) return 0;
  return initialScrollLeft(gridStart, dayStartHour, pxPerHour);
}

export function scrollLeftToHour(hour: number, gridStart: number, pxPerHour: number): number {
  const x = (hour - gridStart) * pxPerHour;
  return x < 0 ? 0 : x;
}

export function scrollLeftToShowEnd(
  endHour: number,
  gridStart: number,
  pxPerHour: number,
  clientWidth: number,
  techColPx: number
): number {
  const contentRight = techColPx + (endHour - gridStart) * pxPerHour;
  const next = contentRight - clientWidth;
  return next < 0 ? 0 : next;
}

export function jobsOnDrawnTechs<T extends { technicianId?: string | null }>(
  jobs: T[],
  technicians: Array<{ id: string }>
): T[] {
  const drawn: Record<string, true> = Object.create(null);
  for (let i = 0; i < technicians.length; i++) drawn[technicians[i].id] = true;
  const out: T[] = [];
  for (let i = 0; i < jobs.length; i++) {
    const id = jobs[i].technicianId;
    if (id && drawn[id]) out.push(jobs[i]);
  }
  return out;
}

export function cueScrollBehavior(prefersReducedMotion: boolean): ScrollBehavior {
  return prefersReducedMotion ? "auto" : "smooth";
}

export type CueFocusNode = {
  focus: (options?: { preventScroll?: boolean }) => void;
};

export type CueFocusRoot = CueFocusNode & {
  querySelector: (selector: string) => CueFocusNode | null;
};

export function cueJobSelector(jobId: string): string {
  return '[data-job-id="' + jobId + '"]';
}

export function resolveCueFocusTarget(root: CueFocusRoot, jobId: string | undefined | null): CueFocusNode {
  if (jobId) {
    const node = root.querySelector(cueJobSelector(jobId));
    if (node) return node;
  }
  return root;
}

/** Hide the cue once the scroller has reached the click target (job edge in view). */
export function offHoursCueRevealed(side: "before" | "after", scrollLeft: number, targetScrollLeft: number): boolean {
  if (side === "before") return scrollLeft > targetScrollLeft + 1;
  return scrollLeft < targetScrollLeft - 1;
}

export type OffHoursCueInfo = {
  /** On-this-day jobs only. Spill-in tails are not counted in cue labels. */
  count: number;
  /** Spill-in tails that sit before/after the working band. Used as scroll targets, not label counts. */
  spillInCount: number;
  bandHour: number;
  targetStartHour: number;
  targetEndHour: number;
  targetJobId?: string;
};

function considerBeforeCue(
  job: BoardLayoutJob,
  dateYmd: string,
  tz: string,
  dayStartHour: number,
  state: { count: number; spillInCount: number; earliest: number; earliestEnd: number; targetJobId?: string },
  isSpillIn: boolean
) {
  const slice = visibleJobSlice(job.scheduledStart, job.durationHours, dateYmd, tz, job.startHour);
  if (!slice) return;
  if (slice.startHour < dayStartHour) {
    if (isSpillIn) state.spillInCount += 1;
    else state.count += 1;
    if (slice.startHour < state.earliest) {
      state.earliest = slice.startHour;
      state.earliestEnd = slice.endHour;
      state.targetJobId = job.id;
    }
  }
}

function considerAfterCue(
  job: BoardLayoutJob,
  dateYmd: string,
  tz: string,
  dayEndHour: number,
  state: { count: number; spillInCount: number; latestStart: number; latestEnd: number; targetJobId?: string },
  isSpillIn: boolean
) {
  const slice = visibleJobSlice(job.scheduledStart, job.durationHours, dateYmd, tz, job.startHour);
  if (!slice) return;
  if (slice.endHour > dayEndHour) {
    if (isSpillIn) state.spillInCount += 1;
    else state.count += 1;
    if (slice.endHour > state.latestEnd) {
      state.latestStart = slice.startHour;
      state.latestEnd = slice.endHour;
      state.targetJobId = job.id;
    }
  }
}

export function beforeHoursCue(
  jobs: BoardLayoutJob[],
  dateYmd: string,
  tz: string,
  dayStartHour: number,
  spillIns?: BoardLayoutJob[]
): OffHoursCueInfo | null {
  const state = { count: 0, spillInCount: 0, earliest: Infinity, earliestEnd: Infinity, targetJobId: undefined as string | undefined };
  for (let i = 0; i < jobs.length; i++) considerBeforeCue(jobs[i], dateYmd, tz, dayStartHour, state, false);
  const extra = spillIns || [];
  for (let i = 0; i < extra.length; i++) considerBeforeCue(extra[i], dateYmd, tz, dayStartHour, state, true);
  if (state.count === 0 && state.spillInCount === 0) return null;
  return {
    count: state.count,
    spillInCount: state.spillInCount,
    bandHour: dayStartHour,
    targetStartHour: state.earliest,
    targetEndHour: state.earliestEnd,
    targetJobId: state.targetJobId,
  };
}

export function afterHoursCue(
  jobs: BoardLayoutJob[],
  dateYmd: string,
  tz: string,
  dayEndHour: number,
  spillIns?: BoardLayoutJob[]
): OffHoursCueInfo | null {
  const state = {
    count: 0,
    spillInCount: 0,
    latestStart: -Infinity,
    latestEnd: -Infinity,
    targetJobId: undefined as string | undefined,
  };
  for (let i = 0; i < jobs.length; i++) considerAfterCue(jobs[i], dateYmd, tz, dayEndHour, state, false);
  const extra = spillIns || [];
  for (let i = 0; i < extra.length; i++) considerAfterCue(extra[i], dateYmd, tz, dayEndHour, state, true);
  if (state.count === 0 && state.spillInCount === 0) return null;
  return {
    count: state.count,
    spillInCount: state.spillInCount,
    bandHour: dayEndHour,
    targetStartHour: state.latestStart,
    targetEndHour: state.latestEnd,
    targetJobId: state.targetJobId,
  };
}

export function offHoursCuePlainText(
  side: "before" | "after",
  count: number,
  bandHour: number,
  compact?: boolean
): string {
  if (count < 1) {
    if (side === "after") {
      if (compact) return "later";
      return "Continues after " + formatHourHeader(bandHour);
    }
    if (compact) return "earlier";
    return "continued from previous day";
  }
  if (compact) {
    return count + (side === "before" ? " earlier" : " later");
  }
  const jobs = count === 1 ? "1 job" : count + " jobs";
  const hour = formatHourHeader(bandHour);
  if (side === "before") return jobs + " before " + hour;
  return jobs + " after " + hour;
}

export function offHoursCueLabel(
  side: "before" | "after",
  count: number,
  bandHour: number,
  compact?: boolean
): string {
  const text = offHoursCuePlainText(side, count, bandHour, compact);
  if (side === "before") return "← " + text;
  return text + " →";
}

/** Accessible name: starts with the visible compact words and contains the full sentence. */
export function offHoursCueAriaLabel(side: "before" | "after", count: number, bandHour: number): string {
  return offHoursCuePlainText(side, count, bandHour, true) + ", " + offHoursCuePlainText(side, count, bandHour);
}

/**
 * Cue strip is reserved for the whole day when off-hours cue info exists
 * (`before || after`). Hidden buttons leave empty slots of the same footprint,
 * so nothing shifts within the day. In-hours-only days render no strip.
 */
export function offHoursCueStripMounted(hasBefore: boolean, hasAfter: boolean): boolean {
  return hasBefore || hasAfter;
}
