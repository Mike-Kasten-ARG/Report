/**
 * Open Opps stale pipeline — client-safe.
 * Last activity is MAX(public.crm_activities.created_at) for that opportunity
 * (CRM #2 call / email / note). No second activity source. Stage edits,
 * next-action due, and close-date aging do not count.
 * Hard rule: no commission fields or copy.
 */

import { CRM_TODAY_TZ, crmLocalIsoDate, crmNyDateKey, formatCrmDay } from "./activitiesMvpModel";
import { isOpenOpportunityStage, parseOpportunityStage } from "./opportunityModel";
import type { CrmOpportunity } from "./opportunityModel";
import { CRM_STALE_DAYS_DEFAULT, CRM_STALE_DAYS_PARAM, CRM_STALE_PARAM } from "./opportunityRoutes";

export const DEFAULT_STALE_DAYS = CRM_STALE_DAYS_DEFAULT;
export { CRM_STALE_PARAM, CRM_STALE_DAYS_PARAM };
export const CRM_STALE_DAYS_MIN = 1;
export const CRM_STALE_DAYS_MAX = 365;

export type CrmLastActivitySource = "activity" | "created";

export type CrmStaleMark = {
  lastActivityAt: string;
  lastActivitySource: CrmLastActivitySource;
  stale: boolean;
  idleDays: number | null;
  staleDays: number;
};

export type CrmStaleOpportunity = CrmOpportunity & CrmStaleMark;

export function parseStaleDays(value: unknown, fallback = DEFAULT_STALE_DAYS): number {
  const raw = String(value == null ? "" : value).trim();
  if (!raw) return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  const days = Math.floor(n);
  if (days < CRM_STALE_DAYS_MIN) return fallback;
  if (days > CRM_STALE_DAYS_MAX) return CRM_STALE_DAYS_MAX;
  return days;
}

export function parseStaleOnly(value: unknown): boolean {
  const raw = String(value == null ? "" : value)
    .trim()
    .toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes" || raw === "stale" || raw === "only";
}

export function staleOnlyFromParams(
  searchParams: { stale?: string | string[] } | null | undefined
): boolean {
  if (!searchParams) return false;
  const raw = searchParams.stale;
  return parseStaleOnly(Array.isArray(raw) ? raw[0] : raw);
}

export function staleDaysFromParams(
  searchParams: { staleDays?: string | string[] } | null | undefined
): number {
  if (!searchParams) return DEFAULT_STALE_DAYS;
  const raw = searchParams.staleDays;
  return parseStaleDays(Array.isArray(raw) ? raw[0] : raw);
}

export function resolveLastActivityAt(opts: {
  lastActivityAt?: string | null;
  createdAt?: string | null;
}): { lastActivityAt: string; lastActivitySource: CrmLastActivitySource } {
  const activity = String(opts.lastActivityAt == null ? "" : opts.lastActivityAt).trim();
  if (activity) return { lastActivityAt: activity, lastActivitySource: "activity" };
  const created = String(opts.createdAt == null ? "" : opts.createdAt).trim();
  return { lastActivityAt: created, lastActivitySource: "created" };
}

export function idleDaysSince(lastActivityAt: unknown, asOf?: string | null): number | null {
  const last = crmNyDateKey(lastActivityAt);
  const today = String(asOf == null ? "" : asOf).trim() || crmLocalIsoDate();
  if (!last || !today) return null;
  const start = Date.parse(last + "T00:00:00.000Z");
  const end = Date.parse(today + "T00:00:00.000Z");
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  return Math.round((end - start) / 86400000);
}

export function isStaleOpenOpportunity(opts: {
  stage?: string | null;
  lastActivityAt?: string | null;
  createdAt?: string | null;
  days?: unknown;
  asOf?: string | null;
}): boolean {
  const stage = String(opts.stage == null ? "" : opts.stage).trim();
  if (stage && !isOpenOpportunityStage(parseOpportunityStage(stage))) return false;
  const resolved = resolveLastActivityAt(opts);
  const threshold = parseStaleDays(opts.days);
  if (!resolved.lastActivityAt) return true;
  const idle = idleDaysSince(resolved.lastActivityAt, opts.asOf);
  if (idle == null) return true;
  return idle >= threshold;
}

export function markStaleOpportunities<T extends { id: string; stage: string; createdAt: string }>(
  rows: T[],
  opts?: {
    lastActivityById?: Record<string, string> | null;
    days?: unknown;
    asOf?: string | null;
  }
): Array<T & CrmStaleMark> {
  const lastActivityById = opts && opts.lastActivityById ? opts.lastActivityById : {};
  const days = parseStaleDays(opts && opts.days);
  const asOf = opts && opts.asOf ? opts.asOf : crmLocalIsoDate();
  const out: Array<T & CrmStaleMark> = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const resolved = resolveLastActivityAt({
      lastActivityAt: lastActivityById[row.id] || "",
      createdAt: row.createdAt,
    });
    const idleDays = resolved.lastActivityAt ? idleDaysSince(resolved.lastActivityAt, asOf) : null;
    out.push({
      ...row,
      lastActivityAt: resolved.lastActivityAt,
      lastActivitySource: resolved.lastActivitySource,
      stale: isStaleOpenOpportunity({
        stage: row.stage,
        lastActivityAt: lastActivityById[row.id] || "",
        createdAt: row.createdAt,
        days: days,
        asOf: asOf,
      }),
      idleDays: idleDays,
      staleDays: days,
    });
  }
  return out;
}

export function filterStaleOpportunities<T>(rows: T[], staleOnly: boolean): T[] {
  if (!staleOnly) return rows;
  const out: T[] = [];
  for (let i = 0; i < rows.length; i++) {
    if ((rows[i] as { stale?: boolean }).stale) out.push(rows[i]);
  }
  return out;
}

export function staleBadgeLabel(mark: Pick<CrmStaleMark, "idleDays">): string {
  if (mark.idleDays != null && Number.isFinite(mark.idleDays) && mark.idleDays > 0) {
    return "Stale · " + String(mark.idleDays) + "d";
  }
  return "Stale";
}

export function staleBadgeTitle(mark: Pick<CrmStaleMark, "lastActivityAt" | "lastActivitySource" | "idleDays" | "staleDays">): string {
  const days = mark.staleDays || DEFAULT_STALE_DAYS;
  const last = mark.lastActivityAt ? formatCrmDay(mark.lastActivityAt) : "never";
  const source = mark.lastActivitySource === "activity" ? "Last call, email, or note" : "No logged call, email, or note — using created date";
  const idle = mark.idleDays != null && Number.isFinite(mark.idleDays) ? String(mark.idleDays) + " idle day" + (mark.idleDays === 1 ? "" : "s") : "no last-activity date";
  return source + " " + last + ". " + idle + " (threshold " + String(days) + " days, " + CRM_TODAY_TZ + ").";
}

export function staleEmptyCopy(): string {
  return "No open opportunities have been idle that long.";
}

export function staleFilterHint(days: number): string {
  return (
    "Stale means no logged call, email, or note on the opportunity in " +
    String(parseStaleDays(days)) +
    " days. Close-date aging is a different KPI."
  );
}
