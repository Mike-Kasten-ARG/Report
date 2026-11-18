/**
 * Shared follow-up date for the Task List calendar.
 *
 * Field name (exclusive): `followUpAt`
 * Shape: ISO date `YYYY-MM-DD` (calendar day, no time, no timezone).
 *
 * PTP next follow-up (not the promised pay date) writes this same field on
 * the same tenant + taskId row. Last write wins; calendar reads followUpAt
 * regardless of source (`task` vs `promise`). Do not rename this field.
 */

import { nyToday } from "./aging";
import type { CollectionTask } from "./tasks";

export const FOLLOW_UP_AT_FIELD = "followUpAt" as const;

export type FollowUpSource = "task" | "promise";

export type FollowUpRecord = {
  taskId: string;
  followUpAt: string;
  source: FollowUpSource;
};

export const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export const MONTH_LABELS = [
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
];

function pad2(n: number) {
  return n < 10 ? "0" + n : String(n);
}

/** America/New_York calendar day as ISO date. Do not use Date#toISOString (UTC shift). */
export function localIsoDate(date?: Date): string {
  return nyToday(date);
}

function utcIsoDate(date: Date): string {
  return date.getUTCFullYear() + "-" + pad2(date.getUTCMonth() + 1) + "-" + pad2(date.getUTCDate());
}

/**
 * Normalize any write to `followUpAt`.
 * Accepts `YYYY-MM-DD` or a full ISO datetime; returns `YYYY-MM-DD` or null.
 */
export function normalizeFollowUpAt(value: unknown): string | null {
  if (value == null) return null;
  if (value instanceof Date) {
    if (isNaN(value.getTime())) return null;
    return utcIsoDate(value);
  }
  const raw = String(value).trim();
  if (!raw || raw === "null" || raw === "undefined") return null;
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    return null;
  }
  return match[1] + "-" + match[2] + "-" + match[3];
}

export function parseIsoDate(value: string): { year: number; month: number; day: number } | null {
  const iso = normalizeFollowUpAt(value);
  if (!iso) return null;
  return {
    year: Number(iso.slice(0, 4)),
    month: Number(iso.slice(5, 7)),
    day: Number(iso.slice(8, 10)),
  };
}

export function isoFromParts(year: number, month: number, day: number): string | null {
  return normalizeFollowUpAt(year + "-" + pad2(month) + "-" + pad2(day));
}

export function addIsoDays(iso: string, days: number): string {
  const parts = parseIsoDate(iso);
  if (!parts) return localIsoDate();
  return utcIsoDate(new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days)));
}

export function weekStartSunday(iso: string): string {
  const parts = parseIsoDate(iso);
  if (!parts) return weekStartSunday(localIsoDate());
  const d = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  return utcIsoDate(new Date(Date.UTC(parts.year, parts.month - 1, parts.day - d.getUTCDay())));
}

export type CalendarCell = {
  followUpAt: string;
  inMonth: boolean;
};

/** 42-cell Sunday-start month grid. */
export function monthGrid(year: number, month: number): CalendarCell[] {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const start = new Date(Date.UTC(year, month - 1, 1 - first.getUTCDay()));
  const cells: CalendarCell[] = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate() + i));
    cells.push({
      followUpAt: utcIsoDate(d),
      inMonth: d.getUTCMonth() === month - 1,
    });
  }
  return cells;
}

export function weekDays(anchorIso: string): string[] {
  const start = weekStartSunday(anchorIso);
  const days: string[] = [];
  for (let i = 0; i < 7; i++) days.push(addIsoDays(start, i));
  return days;
}

export function applyFollowUps(tasks: CollectionTask[], byTaskId: Record<string, string>): CollectionTask[] {
  const out: CollectionTask[] = [];
  const list = Array.isArray(tasks) ? tasks : [];
  for (let i = 0; i < list.length; i++) {
    const task = list[i];
    const followUpAt = normalizeFollowUpAt(byTaskId[task.id]);
    out.push({ ...task, followUpAt: followUpAt });
  }
  return out;
}

export function tasksOnFollowUpDay(tasks: CollectionTask[], day: string): CollectionTask[] {
  const iso = normalizeFollowUpAt(day);
  if (!iso) return [];
  const out: CollectionTask[] = [];
  for (let i = 0; i < tasks.length; i++) {
    if (tasks[i].followUpAt === iso) out.push(tasks[i]);
  }
  return out;
}

export function followUpCountsByDay(tasks: CollectionTask[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (let i = 0; i < tasks.length; i++) {
    const day = tasks[i].followUpAt;
    if (!day) continue;
    counts[day] = (counts[day] || 0) + 1;
  }
  return counts;
}

export function scheduledFollowUpCount(tasks: CollectionTask[]): number {
  let n = 0;
  for (let i = 0; i < tasks.length; i++) {
    if (tasks[i].followUpAt) n += 1;
  }
  return n;
}

export function monthLabel(year: number, month: number): string {
  const name = MONTH_LABELS[month - 1] || "";
  return name ? name + " " + year : String(year);
}

export function formatFollowUpDay(iso: string): string {
  const parts = parseIsoDate(iso);
  if (!parts) return iso;
  const name = MONTH_LABELS[parts.month - 1] || "";
  return name + " " + parts.day + ", " + parts.year;
}
