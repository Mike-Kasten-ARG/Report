/**
 * Tenant-timezone calendar helpers for AskMike Service (A).
 * Production code never hard-codes a year. Tests pass a pinned `now`.
 */

import { parseExplicitIsoDay } from "../years";

export const DEFAULT_SERVICE_TIMEZONE = "America/New_York";

export function isValidTimeZone(value: string): boolean {
  try {
    Intl.DateTimeFormat("en-US", { timeZone: value }).format(new Date(0));
    return true;
  } catch {
    return false;
  }
}

export function normalizeServiceTimezone(value: unknown): string {
  const tz = String(value == null ? "" : value).trim();
  if (tz && isValidTimeZone(tz)) return tz;
  return DEFAULT_SERVICE_TIMEZONE;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** Calendar YYYY-MM-DD in `timeZone` for `now`. */
export function isoDateInTimeZone(now: Date, timeZone: string): string {
  const tz = normalizeServiceTimezone(timeZone);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  function take(type: string): string {
    for (let i = 0; i < parts.length; i++) if (parts[i].type === type) return parts[i].value;
    return "00";
  }
  return take("year") + "-" + take("month") + "-" + take("day");
}

export function monthStartIso(isoDate: string): string {
  const day = parseExplicitIsoDay(isoDate);
  return day ? day.slice(0, 8) + "01" : isoDate;
}

export function parseServiceIsoDate(raw: string | null | undefined): string | null {
  return parseExplicitIsoDay(raw);
}

export function formatTimeInZone(value: string | Date | null | undefined, timeZone: string): string {
  if (value == null || value === "") return "—";
  const d = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: normalizeServiceTimezone(timeZone),
    hour: "numeric",
    minute: "2-digit",
  }).format(d);
}

export function formatLongDateInZone(isoDate: string, timeZone: string): string {
  const day = parseExplicitIsoDay(isoDate);
  if (!day) return isoDate;
  const d = new Date(day + "T12:00:00Z");
  return new Intl.DateTimeFormat("en-US", {
    timeZone: normalizeServiceTimezone(timeZone),
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(d);
}

export { pad2 };
