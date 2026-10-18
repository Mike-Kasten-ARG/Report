import { formatDate, formatLocalDateTime } from "../format/display";
import { nyCalendarIso, parseExplicitIsoDay } from "../years";
import { ArHttpError } from "./errors";
import { MCUBED_AR_TZ, type TemplateCycle } from "./types";

export { MCUBED_AR_TZ };

export function todayEt(now = new Date()): string {
  return nyCalendarIso(now);
}

export function requireIsoDate(raw: unknown, field: string): string {
  const iso = parseExplicitIsoDay(String(raw == null ? "" : raw));
  if (!iso) throw new ArHttpError(400, field + " must be YYYY-MM-DD");
  return iso;
}

export function optionalIsoDate(raw: unknown, field: string): string | null {
  if (raw == null || String(raw).trim() === "") return null;
  return requireIsoDate(raw, field);
}

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

export function parseIsoParts(iso: string): { year: number; month: number; day: number } {
  return {
    year: parseInt(iso.slice(0, 4), 10),
    month: parseInt(iso.slice(5, 7), 10),
    day: parseInt(iso.slice(8, 10), 10),
  };
}

export function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function isoFromParts(year: number, month: number, day: number): string {
  const last = lastDayOfMonth(year, month);
  const use = day > last ? last : day;
  return year + "-" + pad2(month) + "-" + pad2(use);
}

export function addMonthsClamped(iso: string, months: number, anchorDay: number): string {
  const parts = parseIsoParts(iso);
  const idx = parts.year * 12 + (parts.month - 1) + months;
  const year = Math.floor(idx / 12);
  const month = (idx % 12) + 1;
  return isoFromParts(year, month, anchorDay);
}

export function addDaysIso(iso: string, days: number): string {
  const parts = parseIsoParts(iso);
  const d = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days));
  return d.getUTCFullYear() + "-" + pad2(d.getUTCMonth() + 1) + "-" + pad2(d.getUTCDate());
}

export function monthStart(iso: string): string {
  const parts = parseIsoParts(iso);
  return isoFromParts(parts.year, parts.month, 1);
}

export function cycleStep(cycle: TemplateCycle): number {
  return cycle === "quarterly" ? 3 : 1;
}

export function alignedPeriodDate(year: number, month: number, anchorDay: number): string {
  return isoFromParts(year, month, anchorDay);
}

/** Admin UI alias of todayEt. */
export function todayEtIso(now = new Date()): string {
  return todayEt(now);
}

export function parseEtIsoDate(value: unknown): string | null {
  return parseExplicitIsoDay(value == null ? "" : String(value));
}

export function isEtIsoDate(value: unknown): value is string {
  return parseEtIsoDate(value) != null;
}

/** Display an ET calendar day (Oct 18, 2026) or a timestamptz in ET. */
export function formatEtDate(value: unknown, empty = "—"): string {
  if (value == null || value === "") return empty;
  const iso = parseEtIsoDate(value);
  if (iso) return formatDate(iso, empty);
  const text = String(value).trim();
  if (/T|\d{2}:\d{2}/.test(text)) return formatLocalDateTime(text, empty, MCUBED_AR_TZ);
  return empty;
}

/** Ledger/audit createdAt is an ISO timestamp — show it in America/New_York. */
export function formatEtDateTime(value: unknown, empty = "—"): string {
  if (value == null || value === "") return empty;
  const iso = parseEtIsoDate(value);
  if (iso) return formatDate(iso, empty);
  return formatLocalDateTime(value, empty, MCUBED_AR_TZ);
}

export function defaultEtDateInput(now = new Date()): string {
  return todayEt(now);
}
