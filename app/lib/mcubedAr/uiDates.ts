/**
 * Admin UI date helpers. Keep display formatting out of the server lib
 * (`dates.ts`) that cron/send import.
 */

import { formatDate, formatLocalDateTime } from "../format/display";
import { parseExplicitIsoDay } from "../years";
import { todayEt } from "./dates";
import { MCUBED_AR_TZ } from "./types";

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
