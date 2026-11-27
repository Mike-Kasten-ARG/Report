/**
 * Pure dispatch-board math (Part C). Snap/clamp/drop, DST-safe zoned datetimes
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

/** Prototype: dayStart + round(((clientX − laneLeft − grab) / px) * 2) / 2, then clamp. */
export function dropToStartHour(
  clientX: number,
  laneLeft: number,
  grabOffset: number,
  pxPerHour: number,
  dayStart: number,
  duration: number,
  dayEnd: number
): number {
  const raw = dayStart + Math.round(((clientX - laneLeft - grabOffset) / pxPerHour) * 2) / 2;
  return clampStart(raw, duration, dayStart, dayEnd);
}

export function startTimeOptions(dayStart: number, dayEnd: number, duration: number): number[] {
  const last = dayEnd - duration;
  const out: number[] = [];
  for (let h = dayStart; h <= last + 1e-9; h += 0.5) {
    out.push(Math.round(h * 2) / 2);
  }
  return out;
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
  const clock = formatClock(date, tz) + " to " + formatClock(end, tz);
  const local = localDateInTz(date, tz);
  const today = localDateInTz(now, tz);
  if (local === today) return clock;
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
