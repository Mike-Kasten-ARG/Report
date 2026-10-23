/**
 * America/New_York timestamps for tables, reports, and freshness stamps.
 * Always suffix "ET" (never EDT/EST). Date-only values stay calendar dates.
 */

import { DISPLAY_LOCALE, DISPLAY_TZ, formatDate, hasClockTime } from "./display";

const ET_SUFFIX = " ET";

function toInstant(value: unknown): Date | null {
  if (value == null || value === "") return null;
  if (value instanceof Date) return isNaN(value.getTime()) ? null : value;
  const text = String(value).trim();
  if (!text) return null;
  const parsed = new Date(text);
  return isNaN(parsed.getTime()) ? null : parsed;
}

export function looksIsoDateTime(value: unknown): boolean {
  if (value instanceof Date) return !isNaN(value.getTime());
  const text = String(value == null ? "" : value).trim();
  if (!text) return false;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/i.test(text)) return true;
  if (/\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/i.test(text) && /GMT|UTC/i.test(text)) return true;
  return false;
}

function normalizeClockLabel(formatted: string): string {
  return formatted
    .replace(/\u202f/g, " ")
    .replace(/\u00a0/g, " ")
    .replace(/,(\s+\d{1,2}:\d{2}\s)/, "$1");
}

/** "Oct 21, 2026 3:42 PM ET" — America/New_York, always ET. */
export function formatDateTimeET(value: unknown, empty = "—"): string {
  if (value == null || value === "") return empty;
  if (!hasClockTime(value)) {
    const dateOnly = formatDate(value, "");
    return dateOnly || empty;
  }
  const instant = toInstant(value);
  if (!instant) return formatDate(value, empty);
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

/** ISO / Date-dump clock values for DataTable and report cells; otherwise null. */
export function formatCellTimestamp(value: unknown, empty = "—"): string | null {
  if (value == null || value === "") return null;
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
