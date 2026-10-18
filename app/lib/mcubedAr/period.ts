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

function anchorOf(template: TemplatePeriodInput): number {
  return clampAnchor(template.anchorDay, parseIsoParts(requireIsoDate(template.startDate, "startDate")).day);
}

/**
 * Period starts from startDate through throughDate inclusive.
 * day = min(anchor_day, last day of month). period_end = next date - 1.
 */
export function periodDates(template: TemplatePeriodInput, throughDate: string): PeriodRange[] {
  const start = requireIsoDate(template.startDate, "startDate");
  const through = requireIsoDate(throughDate, "throughDate");
  const step = cycleStep(template.cycle);
  const anchor = anchorOf(template);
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

export function currentPeriod(template: TemplatePeriodInput, today: string): PeriodRange | null {
  const periods = periodDates(template, today);
  return periods.length ? periods[periods.length - 1] : null;
}

/**
 * Periods that generation may insert.
 * New templates (no invoices yet) get only the current period — no historical blast.
 * After resume, skip periods that started while paused (period_start < resumed_at),
 * except the current period.
 */
export function duePeriods(
  template: TemplatePeriodInput,
  today: string,
  opts?: { hasInvoices?: boolean; resumedAt?: string | null; sincePeriodStart?: string | null }
): PeriodRange[] {
  const periods = periodDates(template, today);
  if (!periods.length) return [];
  const current = periods[periods.length - 1];
  if (!opts || !opts.hasInvoices) return [current];
  const resume = opts.resumedAt ? String(opts.resumedAt).slice(0, 10) : "";
  const since = opts.sincePeriodStart ? String(opts.sincePeriodStart).slice(0, 10) : "";
  const floor = resume || since;
  if (!floor) return periods;
  const out: PeriodRange[] = [];
  for (let i = 0; i < periods.length; i++) {
    const p = periods[i];
    if (p.periodStart >= floor || p.periodStart === current.periodStart) out.push(p);
  }
  return out;
}

export function nextRunDate(template: TemplatePeriodInput, existingPeriodStarts: string[] = []): string {
  const start = requireIsoDate(template.startDate, "startDate");
  const step = cycleStep(template.cycle);
  const anchor = anchorOf(template);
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

export function nextDueRunDate(
  template: TemplatePeriodInput,
  existingPeriodStarts: string[],
  today: string,
  resumedAt?: string | null
): string {
  const existing = existingPeriodStarts || [];
  const lastExisting = existing.length ? existing.slice().sort()[existing.length - 1] : "";
  const due = duePeriods(template, today, {
    hasInvoices: existing.length > 0,
    resumedAt: resumedAt || null,
    sincePeriodStart: lastExisting || null,
  });
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < existing.length; i++) {
    const key = String(existing[i] || "").trim().slice(0, 10);
    if (key) seen[key] = true;
  }
  for (let i = 0; i < due.length; i++) {
    if (!seen[due[i].periodStart]) return due[i].periodStart;
  }
  const current = currentPeriod(template, today);
  const step = cycleStep(template.cycle);
  const anchor = anchorOf(template);
  if (current) return addMonthsClamped(current.periodStart, step, anchor);
  return requireIsoDate(template.startDate, "startDate");
}
