import { addDaysIso, addMonthsClamped, cycleStep, parseIsoParts, requireIsoDate } from "./dates";
import type { PeriodRange, TemplateCycle } from "./types";

export type TemplatePeriodInput = {
  cycle: TemplateCycle;
  startDate: string;
  anchorDay: number;
};

function clampAnchor(value: unknown, fallbackDay: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallbackDay;
  return Math.max(1, Math.min(31, Math.trunc(n)));
}

/**
 * Period starts from startDate through throughDate inclusive.
 * day = min(anchor_day, last day of month). period_end = next date - 1.
 */
export function periodDates(template: TemplatePeriodInput, throughDate: string): PeriodRange[] {
  const start = requireIsoDate(template.startDate, "startDate");
  const through = requireIsoDate(throughDate, "throughDate");
  const step = cycleStep(template.cycle);
  const anchor = clampAnchor(template.anchorDay, parseIsoParts(start).day);
  const out: PeriodRange[] = [];
  if (start > through) return out;
  let current = start;
  while (current <= through) {
    const next = addMonthsClamped(current, step, anchor);
    out.push({ periodStart: current, periodEnd: addDaysIso(next, -1) });
    current = next;
  }
  return out;
}

export function nextRunDate(template: TemplatePeriodInput, existingPeriodStarts: string[] = []): string {
  const start = requireIsoDate(template.startDate, "startDate");
  const step = cycleStep(template.cycle);
  const anchor = clampAnchor(template.anchorDay, parseIsoParts(start).day);
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < existingPeriodStarts.length; i++) {
    const key = String(existingPeriodStarts[i] || "").trim().slice(0, 10);
    if (key) seen[key] = true;
  }
  let current = start;
  for (let i = 0; i < 240; i++) {
    if (!seen[current]) return current;
    current = addMonthsClamped(current, step, anchor);
  }
  return current;
}
