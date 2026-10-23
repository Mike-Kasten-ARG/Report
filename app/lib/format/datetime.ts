/**
 * America/New_York timestamps for tables, reports, and freshness stamps.
 * Always suffix "ET" (never EDT/EST). Calendar dates stay date-only in UTC.
 */

import { DISPLAY_LOCALE, DISPLAY_TZ, formatDate, hasClockTime } from "./display";

const ET_SUFFIX = " ET";
const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_UTC_MIDNIGHT =
  /^(\d{4}-\d{2}-\d{2})T00:00:00(?:\.\d+)?(?:Z|[+-]00:?00)?$/i;
const ZONELESS_DATE_TIME = /^(\d{4}-\d{2}-\d{2})[T\s](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)$/;
const ZONELESS_MIDNIGHT = /^(\d{4}-\d{2}-\d{2})[T\s]00:00:00(?:\.\d+)?$/;

function pad2(n: number) {
  return n < 10 ? "0" + n : String(n);
}

function isUtcMidnightInstant(value: Date): boolean {
  return (
    value.getUTCHours() === 0 &&
    value.getUTCMinutes() === 0 &&
    value.getUTCSeconds() === 0 &&
    value.getUTCMilliseconds() === 0
  );
}

/** node-postgres DATE when the host TZ is America/New_York (or any local zone). */
function isLocalMidnightInstant(value: Date): boolean {
  return (
    value.getHours() === 0 &&
    value.getMinutes() === 0 &&
    value.getSeconds() === 0 &&
    value.getMilliseconds() === 0
  );
}

function zoneParts(value: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(value);
  const map: Record<string, string> = {};
  for (let i = 0; i < parts.length; i++) {
    if (parts[i].type !== "literal") map[parts[i].type] = parts[i].value;
  }
  const hour = Number(map.hour);
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: hour === 24 ? 0 : hour,
    minute: Number(map.minute),
    second: Number(map.second),
  };
}

/** Exact midnight on the America/New_York wall clock (04:00Z EDT / 05:00Z EST). */
function isEtMidnightInstant(value: Date): boolean {
  if (value.getUTCMilliseconds() !== 0) return false;
  const clock = zoneParts(value, DISPLAY_TZ);
  return clock.hour === 0 && clock.minute === 0 && clock.second === 0;
}

function isMidnightCalendarInstant(value: Date): boolean {
  return isUtcMidnightInstant(value) || isLocalMidnightInstant(value) || isEtMidnightInstant(value);
}

function calendarYmdFromDate(value: Date): string | null {
  if (isUtcMidnightInstant(value)) return value.toISOString().slice(0, 10);
  if (isLocalMidnightInstant(value)) {
    return value.getFullYear() + "-" + pad2(value.getMonth() + 1) + "-" + pad2(value.getDate());
  }
  if (isEtMidnightInstant(value)) {
    const clock = zoneParts(value, DISPLAY_TZ);
    return clock.year + "-" + pad2(clock.month) + "-" + pad2(clock.day);
  }
  return null;
}

/** Exact UTC midnight, local midnight, midnight ET, or a plain YYYY-MM-DD calendar day. */
export function isCalendarDate(value: unknown): boolean {
  if (value == null || value === "") return false;
  if (value instanceof Date) {
    if (isNaN(value.getTime())) return false;
    return isMidnightCalendarInstant(value);
  }
  const text = String(value).trim();
  if (!text) return false;
  if (YMD.test(text)) return true;
  if (ISO_UTC_MIDNIGHT.test(text)) return true;
  if (ZONELESS_MIDNIGHT.test(text)) return true;
  if (/\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/i.test(text) && /GMT|UTC/i.test(text)) {
    const dumped = new Date(text);
    return !isNaN(dumped.getTime()) && isMidnightCalendarInstant(dumped);
  }
  const instant = toInstant(text);
  return !!(instant && isMidnightCalendarInstant(instant));
}

function toInstant(value: unknown): Date | null {
  if (value == null || value === "") return null;
  if (value instanceof Date) return isNaN(value.getTime()) ? null : value;
  const text = String(value).trim();
  if (!text) return null;
  const zoneLess = ZONELESS_DATE_TIME.exec(text);
  if (zoneLess) {
    const parsed = new Date(zoneLess[1] + "T" + zoneLess[2] + "Z");
    return isNaN(parsed.getTime()) ? null : parsed;
  }
  const parsed = new Date(text);
  return isNaN(parsed.getTime()) ? null : parsed;
}

export function looksIsoDateTime(value: unknown): boolean {
  if (value instanceof Date) return !isNaN(value.getTime());
  const text = String(value == null ? "" : value).trim();
  if (!text) return false;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/i.test(text)) return true;
  if (ZONELESS_DATE_TIME.test(text)) return true;
  if (/\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/i.test(text) && /GMT|UTC/i.test(text)) return true;
  return false;
}

function normalizeClockLabel(formatted: string): string {
  return formatted
    .replace(/\u202f/g, " ")
    .replace(/\u00a0/g, " ")
    .replace(/,(\s+\d{1,2}:\d{2}\s)/, "$1");
}

function formatCalendarDate(value: unknown, empty: string): string {
  if (value instanceof Date && !isNaN(value.getTime())) {
    const ymd = calendarYmdFromDate(value);
    if (ymd) {
      const dateOnly = formatDate(ymd, "");
      return dateOnly || empty;
    }
  }
  const dateOnly = formatDate(value, "");
  return dateOnly || empty;
}

/** "Oct 21, 2026 3:42 PM ET" — America/New_York, always ET. Calendar dates stay "Oct 23, 2026". */
export function formatDateTimeET(value: unknown, empty = "—"): string {
  if (value == null || value === "") return empty;
  if (isCalendarDate(value)) return formatCalendarDate(value, empty);
  if (!hasClockTime(value) && !(value instanceof Date)) {
    const dateOnly = formatDate(value, "");
    return dateOnly || empty;
  }
  const instant = toInstant(value);
  if (!instant) return formatDate(value, empty);
  if (isMidnightCalendarInstant(instant)) return formatCalendarDate(instant, empty);
  const formatted = new Intl.DateTimeFormat(DISPLAY_LOCALE, {
    timeZone: DISPLAY_TZ,
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(instant);
  if (!formatted || /GMT|T\d{2}:\d{2}:\d{2}|Z$/i.test(formatted)) return empty;
  return normalizeClockLabel(formatted) + ET_SUFFIX;
}

/** ISO / Date-dump values for DataTable, reports, and CSV; otherwise null. */
export function formatCellTimestamp(value: unknown, empty = "—"): string | null {
  if (value == null || value === "") return null;
  if (isCalendarDate(value)) {
    if (value instanceof Date || looksIsoDateTime(value) || YMD.test(String(value).trim())) {
      return formatDateTimeET(value, empty);
    }
    return null;
  }
  if (!hasClockTime(value) || !looksIsoDateTime(value)) return null;
  return formatDateTimeET(value, empty);
}

/** Fits "Oct 16, 2026" and "Oct 16, 2026 3:42 PM ET" without wrap or ellipsis. */
export const DATETIME_ET_MIN_WIDTH = "14rem";
export const ORDER_NUM_MIN_WIDTH = "8rem";

export type FitColumnProps = { className: string; minWidth: string };

export function datetimeEtColumnProps(): FitColumnProps {
  return { className: "whitespace-nowrap", minWidth: DATETIME_ET_MIN_WIDTH };
}

export function orderNumColumnProps(): FitColumnProps {
  return { className: "whitespace-nowrap", minWidth: ORDER_NUM_MIN_WIDTH };
}
