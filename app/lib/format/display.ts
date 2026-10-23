/**
 * Single display-format layer for Ask Mike BI / CRM / Collections.
 * Every on-screen number, date, month, and currency should go through here
 * so signs, decimals, and calendar labels stay consistent.
 *
 * Money: negatives are -$36.61 or ($36.61) — never $-36.61.
 * Months: Jan 2024 — never 24-01.
 * Dates: never raw JS Date strings like "Tue Mar 04 2025 00:00:00 GMT+0000".
 */

import { capIsoToNyToday, nyCalendarIso } from "../years";

export const DISPLAY_TZ = "America/New_York";
export const DISPLAY_LOCALE = "en-US";

export const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export const MONTH_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export type MoneyStyle = "signed" | "accounting";

/** Compact K/M starts here so values like $1,457 stay readable. */
export const COMPACT_MONEY_THRESHOLD = 10000;

export const UNAVAILABLE_LABEL = "Not available";

export type MoneyOpts = {
  style?: MoneyStyle;
  compact?: boolean;
  /** Exact money defaults to 2. Compact K/M defaults to 0 for K and 2 for M. */
  digits?: number;
  empty?: string;
};

export type NumberOpts = {
  digits?: number;
  compact?: boolean;
  empty?: string;
};

export type PctOpts = {
  alreadyPercent?: boolean;
  digits?: number;
  empty?: string;
};

const JS_DATE_DUMP =
  /^(Sun|Mon|Tue|Wed|Thu|Fri|Sat)\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2}\s+\d{4}\s+\d{2}:\d{2}:\d{2}\s+GMT/i;

const JS_DATE_DUMP_G =
  /(Sun|Mon|Tue|Wed|Thu|Fri|Sat)\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2}\s+\d{4}\s+\d{2}:\d{2}:\d{2}\s+GMT[^\s)]*(?:\s+\([^)]+\))?/gi;

function emptyLabel(opts?: { empty?: string }) {
  return opts && opts.empty != null ? opts.empty : "—";
}

export function toFiniteNumber(value: unknown): number | null {
  if (value == null || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function groupNumber(abs: number, digits: number) {
  return abs.toLocaleString(DISPLAY_LOCALE, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function moneyBody(abs: number, digits: number) {
  return "$" + groupNumber(abs, digits);
}

function withMoneySign(value: number, body: string, style: MoneyStyle) {
  if (value < 0) return style === "accounting" ? "(" + body + ")" : "-" + body;
  return body;
}

/** Round to display digits and collapse -0 so tiny remainders never print as ($0.00). */
export function roundMoney(value: number, digits = 2): number {
  const places = Number.isFinite(digits) ? digits : 2;
  const factor = Math.pow(10, places < 0 ? 0 : places);
  const rounded = Math.round(Number(value) * factor) / factor;
  return rounded === 0 ? 0 : rounded;
}

export function formatMoney(value: unknown, opts?: MoneyOpts): string {
  const raw = toFiniteNumber(value);
  if (raw == null) return emptyLabel(opts);
  const style: MoneyStyle = opts && opts.style ? opts.style : "signed";
  if (opts && opts.compact) {
    const kDigits = opts.digits != null ? opts.digits : 0;
    const mDigits = opts.digits != null ? opts.digits : 2;
    const abs = Math.abs(raw);
    if (abs >= 1000000) {
      const n = roundMoney(raw / 1000000, mDigits);
      return withMoneySign(n, moneyBody(Math.abs(n), mDigits) + "M", style);
    }
    if (abs >= COMPACT_MONEY_THRESHOLD) {
      const n = roundMoney(raw / 1000, kDigits);
      return withMoneySign(n, moneyBody(Math.abs(n), kDigits) + "K", style);
    }
    const n = roundMoney(raw, kDigits);
    return withMoneySign(n, moneyBody(Math.abs(n), kDigits), style);
  }
  const digits = opts && opts.digits != null ? opts.digits : 2;
  const n = roundMoney(raw, digits);
  return withMoneySign(n, moneyBody(Math.abs(n), digits), style);
}

export function formatMoneyCompact(value: unknown, empty = "—") {
  return formatMoney(value, { compact: true, empty: empty });
}

export function formatMoneyExact(value: unknown, style: MoneyStyle = "signed", empty = "—") {
  return formatMoney(value, { style: style, digits: 2, empty: empty });
}

export function formatNumber(value: unknown, opts?: NumberOpts): string {
  const n = toFiniteNumber(value);
  if (n == null) return emptyLabel(opts);
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (opts && opts.compact) {
    const digits = opts.digits != null ? opts.digits : 2;
    if (abs >= 1000000) return sign + (abs / 1000000).toFixed(digits) + "M";
    if (abs >= 1000) return sign + (abs / 1000).toFixed(opts.digits != null ? opts.digits : 0) + "K";
    return sign + groupNumber(abs, 0);
  }
  const digits = opts && opts.digits != null ? opts.digits : 0;
  return sign + groupNumber(abs, digits);
}

export function formatCount(value: unknown, empty = "—") {
  return formatNumber(value, { digits: 0, empty: empty });
}

/** Append a pricing/stock unit so "$595.35 / M" reconciles with qty and stock value. */
export function formatWithUnit(text: unknown, unit: unknown): string {
  const t = String(text == null ? "" : text).trim();
  const u = String(unit == null ? "" : unit).trim();
  if (!t || t === "—" || !u) return t;
  if (t.endsWith(" / " + u)) return t;
  return t + " / " + u;
}

export function formatQty(value: unknown, empty = "—") {
  const n = toFiniteNumber(value);
  if (n == null) return empty;
  if (Math.abs(n) >= 100) return formatNumber(n, { digits: 0, empty: empty });
  const sign = n < 0 ? "-" : "";
  return sign + Math.abs(n).toFixed(1);
}

export function formatPct(value: unknown, opts?: PctOpts): string {
  const n = toFiniteNumber(value);
  if (n == null) return emptyLabel(opts);
  const digits = opts && opts.digits != null ? opts.digits : 1;
  const v = opts && opts.alreadyPercent ? n : n * 100;
  return v.toFixed(digits) + "%";
}

export function formatRatio(value: unknown, empty = "—") {
  const n = toFiniteNumber(value);
  if (n == null) return empty;
  return n.toFixed(2) + "x";
}

export function formatDays(value: unknown, empty = "—") {
  const n = toFiniteNumber(value);
  if (n == null) return empty;
  const days = Math.round(n);
  return String(days) + (days === 1 ? " day" : " days");
}

export function formatCard(format: string, value: unknown) {
  if (format === "pct") return formatPct(value);
  if (format === "ratio") return formatRatio(value);
  if (format === "days") {
    const n = toFiniteNumber(value);
    if (n == null) return "—";
    return n.toFixed(1);
  }
  if (format === "count" || format === "qty") return formatNumber(value);
  return formatMoneyExact(value, format === "accounting" ? "accounting" : "signed");
}

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

export type DateParts = { year: number; month: number; day?: number };

/**
 * Repair Inform / 2-digit / 3-digit year bugs (06 → 2006, 206 → 2006, 2206 → 2006).
 * Years already in 1900–2099 stay. Absurd years are dropped.
 */
export function sanitizeCalendarYear(year: number): number | null {
  if (!Number.isFinite(year)) return null;
  const y = Math.trunc(year);
  if (y >= 1900 && y <= 2099) return y;
  if (y >= 0 && y <= 99) return y >= 70 ? 1900 + y : 2000 + y;
  if (y >= 100 && y <= 999) return 2000 + (y % 100);
  if (y >= 2100 && y <= 2299) return 2000 + (y % 100);
  return null;
}

function withSanitizedYear(parts: DateParts | null): DateParts | null {
  if (!parts) return null;
  const year = sanitizeCalendarYear(parts.year);
  if (year == null) return null;
  const month = parts.month;
  if (!Number.isInteger(month) || month < 1 || month > 12) return null;
  const day = parts.day;
  if (day != null && (!Number.isInteger(day) || day < 1 || day > 31)) {
    return { year: year, month: month };
  }
  return { year: year, month: month, day: day };
}

function unwrapDateish(value: unknown, depth = 0): unknown {
  if (value == null || value === "" || depth > 4) return value;
  if (value instanceof Date) return value;
  if (typeof value !== "object") return value;
  const rec = value as { value?: unknown };
  if (!Object.prototype.hasOwnProperty.call(rec, "value")) return value;
  const inner = rec.value;
  if (inner == null || inner === "") return value;
  return unwrapDateish(inner, depth + 1);
}

export function parseDateParts(value: unknown): DateParts | null {
  const raw = unwrapDateish(value);
  if (raw !== value) return parseDateParts(raw);
  if (value == null || value === "") return null;
  if (value instanceof Date) {
    if (isNaN(value.getTime())) return null;
    return withSanitizedYear({
      year: value.getUTCFullYear(),
      month: value.getUTCMonth() + 1,
      day: value.getUTCDate(),
    });
  }
  const text = String(value).trim();
  if (!text) return null;
  if (typeof value === "number" && Number.isInteger(value) && value >= 19000101 && value <= 20991231) {
    const stamp = String(value);
    return parseDateParts(stamp.slice(0, 4) + "-" + stamp.slice(4, 6) + "-" + stamp.slice(6, 8));
  }
  const iso = /^(\d{3,4})-(\d{2})(?:-(\d{2}))?(?:[T\s].*)?$/.exec(text);
  if (iso) {
    const year = sanitizeCalendarYear(Number(iso[1]));
    const month = Number(iso[2]);
    const day = iso[3] ? Number(iso[3]) : undefined;
    return withSanitizedYear(year == null ? null : { year: year, month: month, day: day });
  }
  const yyyymmdd = /^(\d{4})(\d{2})(\d{2})$/.exec(text);
  if (yyyymmdd) {
    return withSanitizedYear({
      year: Number(yyyymmdd[1]),
      month: Number(yyyymmdd[2]),
      day: Number(yyyymmdd[3]),
    });
  }
  const yyyymm = /^(\d{4})(\d{2})$/.exec(text);
  if (yyyymm) {
    const month = Number(yyyymm[2]);
    if (month >= 1 && month <= 12) return withSanitizedYear({ year: Number(yyyymm[1]), month: month });
  }
  const us = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})(?:[T\s].*)?$/.exec(text);
  if (us) {
    const month = Number(us[1]);
    const day = Number(us[2]);
    const year = sanitizeCalendarYear(Number(us[3]));
    if (year != null && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return withSanitizedYear({ year: year, month: month, day: day });
    }
  }
  if (typeof value === "object" && value) {
    const rec = value as { year?: unknown; month?: unknown; day?: unknown };
    const year = sanitizeCalendarYear(Number(rec.year));
    const month = Number(rec.month);
    if (year != null && Number.isInteger(month) && month >= 1 && month <= 12) {
      const day = rec.day == null ? undefined : Number(rec.day);
      return withSanitizedYear({
        year: year,
        month: month,
        day: Number.isInteger(day) ? day : undefined,
      });
    }
  }
  const dumped = new Date(text);
  if (!isNaN(dumped.getTime()) && (JS_DATE_DUMP.test(text) || /T|\d{4}-\d{2}/.test(text))) {
    return withSanitizedYear({
      year: dumped.getUTCFullYear(),
      month: dumped.getUTCMonth() + 1,
      day: dumped.getUTCDate(),
    });
  }
  return null;
}

/** Latest plausible calendar stamp, capped at the NY review date. Never a future book-through. */
export function pickAsOfStamp(values: unknown[], now = new Date()): string | null {
  let best = "";
  for (let i = 0; i < values.length; i++) {
    const iso = formatDateISO(values[i], "");
    if (!iso) continue;
    const capped = capIsoToNyToday(iso, now);
    if (capped > best) best = capped;
  }
  return best || null;
}

export function reviewAsOfIso(now = new Date()) {
  return nyCalendarIso(now);
}

/** Replace raw `Tue Mar 04 2025 00:00:00 GMT+0000` dumps inside forecast / driver copy. */
export function scrubJsDateDumps(text: unknown, empty = ""): string {
  const raw = String(text == null ? "" : text);
  if (!raw) return empty;
  return raw.replace(JS_DATE_DUMP_G, function (match) {
    return formatDate(match, match);
  });
}

function monthName(month: number, long = false) {
  return (long ? MONTH_LONG[month - 1] : MONTH_SHORT[month - 1]) || String(month);
}

/** Jan 2024 — never 24-01 or YY-MM. */
export function formatMonth(value: unknown, empty = "—"): string {
  if (value && typeof value === "object" && !(value instanceof Date) && "year" in (value as object)) {
    const rec = value as DateParts;
    const year = Number(rec.year);
    const month = Number(rec.month);
    if (Number.isInteger(year) && month >= 1 && month <= 12) {
      return monthName(month) + " " + String(year);
    }
  }
  const parts = parseDateParts(value);
  if (!parts) {
    const text = String(value == null ? "" : value).trim();
    return text ? text : empty;
  }
  return monthName(parts.month) + " " + String(parts.year);
}

/** Aug 24 — short axis / sparkline date, never a raw Date.toString() dump. */
export function formatShortDate(value: unknown, empty = "—"): string {
  const parts = parseDateParts(value);
  if (!parts || parts.day == null) {
    if (parts) return monthName(parts.month);
    const text = String(value == null ? "" : value).trim();
    return text ? text : empty;
  }
  return monthName(parts.month) + " " + Number(parts.day);
}

/** Keys MiniTable / 360 open-orders may carry a date under besides the column key. */
export const DATE_FIELD_FALLBACKS = [
  "ordDate",
  "ord_date",
  "invDate",
  "inv_date",
  "quoteDate",
  "quote_date",
  "date",
  "shipDate",
  "ship_date",
  "reqDate",
  "req_date",
  "promiseDate",
  "promise_date",
  "orderDate",
  "order_date",
];

function dateHasDay(value: unknown): boolean {
  const parts = parseDateParts(value);
  return !!(parts && parts.day);
}

/**
 * Prefer `primary`, then other real date columns on the row. Used when the
 * chosen field is empty or a Date the overlay emptied, while ship/req/promise
 * still has a value.
 */
export function pickDisplayDate(row: unknown, primary?: string): unknown {
  if (row == null) return row;
  if (typeof row !== "object") return row;
  const rec = row as Record<string, unknown>;
  const keys = primary ? [primary].concat(DATE_FIELD_FALLBACKS) : DATE_FIELD_FALLBACKS;
  const seen: Record<string, true> = {};
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (seen[key]) continue;
    seen[key] = true;
    const value = rec[key];
    if (value == null || value === "") continue;
    if (dateHasDay(value)) return value;
  }
  return primary ? rec[primary] : null;
}

export function formatDate(value: unknown, empty = "—"): string {
  if (value == null || value === "") return empty;
  const raw = unwrapDateish(value);
  if (raw !== value) return formatDate(raw, empty);
  const text = String(value).trim();
  if (text === "[object Object]") {
    const nested = parseDateParts(value);
    if (nested && nested.day) return monthName(nested.month) + " " + Number(nested.day) + ", " + nested.year;
    if (nested) return formatMonth(nested, empty);
    return empty;
  }
  if (JS_DATE_DUMP.test(text)) {
    const parsed = parseDateParts(text);
    if (parsed && parsed.day) {
      return monthName(parsed.month) + " " + Number(parsed.day) + ", " + parsed.year;
    }
  }
  const parts = parseDateParts(value);
  if (!parts || !parts.day) {
    if (parts) return formatMonth(parts, empty);
    return text || empty;
  }
  return monthName(parts.month) + " " + Number(parts.day) + ", " + parts.year;
}

export function formatDateLong(value: unknown, empty = "—"): string {
  const parts = parseDateParts(value);
  if (!parts || !parts.day) return formatDate(value, empty);
  return monthName(parts.month, true) + " " + Number(parts.day) + ", " + parts.year;
}

export function formatDateISO(value: unknown, empty = ""): string {
  const parts = parseDateParts(value);
  if (!parts) return empty;
  const day = parts.day != null ? pad2(parts.day) : "01";
  return parts.year + "-" + pad2(parts.month) + "-" + day;
}

export function formatDateTime(value: unknown, empty = "—"): string {
  return formatLocalDateTime(value, empty, DISPLAY_TZ);
}

function toInstant(value: unknown): Date | null {
  const raw = unwrapDateish(value);
  if (raw !== value) return toInstant(raw);
  if (value == null || value === "") return null;
  if (value instanceof Date) return isNaN(value.getTime()) ? null : value;
  const text = String(value).trim();
  if (!text) return null;
  const parsed = new Date(text);
  return isNaN(parsed.getTime()) ? null : parsed;
}

export function hasClockTime(value: unknown): boolean {
  if (value instanceof Date) return true;
  const text = String(value == null ? "" : value).trim();
  if (!text) return false;
  return /T\d{2}:\d{2}|GMT|\d{2}:\d{2}:\d{2}/i.test(text);
}

/**
 * Readable local timestamp, e.g. "Oct 17, 2026, 7:45 PM".
 * Pass `timeZone` in tests; omit it so Intl uses the viewer's zone.
 * Date-only values stay calendar dates (no midnight clock).
 */
export function formatLocalDateTime(value: unknown, empty = "—", timeZone?: string): string {
  if (value == null || value === "") return empty;
  if (!hasClockTime(value)) {
    const dateOnly = formatDate(value, "");
    return dateOnly || empty;
  }
  const instant = toInstant(value);
  if (!instant) return formatDate(value, empty);
  const opts: Intl.DateTimeFormatOptions = {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  };
  if (timeZone) opts.timeZone = timeZone;
  const formatted = new Intl.DateTimeFormat(DISPLAY_LOCALE, opts).format(instant);
  if (!formatted || /GMT|T\d{2}:\d{2}:\d{2}|Z$/i.test(formatted)) return empty;
  return formatted;
}

export function formatDateRange(start: unknown, end: unknown, empty = "—"): string {
  const a = formatDate(start, "");
  const b = formatDate(end, "");
  if (!a && !b) return empty;
  if (!a) return b;
  if (!b) return a;
  return a + " → " + b;
}

export function formatAsOf(value: unknown, empty = "—"): string {
  const label = formatDate(value, "");
  return label ? "As of " + label : empty;
}

export function formatRelativeTime(value: unknown, now = new Date()): string {
  if (value == null || value === "") return "";
  const raw = value instanceof Date ? value : new Date(String(value));
  if (isNaN(raw.getTime())) return "";
  const ms = now.getTime() - raw.getTime();
  if (ms < 0) return "just now";
  const minutes = Math.floor(ms / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return minutes === 1 ? "1 minute ago" : minutes + " minutes ago";
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? "1 hour ago" : hours + " hours ago";
  const days = Math.floor(hours / 24);
  return days === 1 ? "1 day ago" : days + " days ago";
}
