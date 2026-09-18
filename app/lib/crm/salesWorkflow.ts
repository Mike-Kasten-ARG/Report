/**
 * MVP sales workflow helpers. Follow-up + next action live on
 * public.crm_activities.subject (due:YYYY-MM-DD | next:text).
 * No CREATE/ALTER. No NTE_* / collection_* tables.
 */

import type { CrmActivityNote } from "./activityModel";
import { CRM_TODAY_HREF } from "./nav";

export const CRM_ACTIVITY_DUE_PREFIX = "due:";
export const CRM_ACTIVITY_NEXT_PREFIX = "next:";

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function textValue(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

export function parseIsoDate(value: unknown): string {
  const raw = textValue(value);
  if (!raw) return "";
  const day = raw.slice(0, 10);
  if (!ISO_DATE_RE.test(day)) return "";
  const ms = Date.parse(day + "T00:00:00.000Z");
  if (!Number.isFinite(ms)) return "";
  return day;
}

export function todayIso(now?: Date): string {
  const d = now || new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())).toISOString().slice(0, 10);
}

export function requireNextActionForStage(stage: unknown): boolean {
  const raw = textValue(stage).toLowerCase();
  return raw === "quote" || raw === "won" || raw === "lost";
}

export function requireStageNextAction(opts: { stage: unknown; nextAction: unknown; followUpAt: unknown }): string {
  if (!requireNextActionForStage(opts.stage)) return "";
  const nextAction = textValue(opts.nextAction);
  const followUpAt = parseIsoDate(opts.followUpAt);
  if (!nextAction) return "Next action is required before moving to Quote, Won, or Lost.";
  if (!followUpAt) return "Follow-up date is required before moving to Quote, Won, or Lost.";
  return "";
}

export type CrmActivityMeta = {
  followUpAt: string;
  nextAction: string;
  title: string;
};

export function parseCrmActivityMeta(subject: unknown): CrmActivityMeta {
  const raw = textValue(subject);
  const parts = raw.split("|").map(function (part) {
    return part.trim();
  });
  const meta: CrmActivityMeta = { followUpAt: "", nextAction: "", title: "" };
  const leftover: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const lower = part.toLowerCase();
    if (lower.indexOf(CRM_ACTIVITY_DUE_PREFIX) === 0) {
      meta.followUpAt = parseIsoDate(part.slice(CRM_ACTIVITY_DUE_PREFIX.length));
      continue;
    }
    if (lower.indexOf(CRM_ACTIVITY_NEXT_PREFIX) === 0) {
      meta.nextAction = part.slice(CRM_ACTIVITY_NEXT_PREFIX.length).trim();
      continue;
    }
    if (part) leftover.push(part);
  }
  meta.title = leftover.join(" | ");
  return meta;
}

export function composeCrmActivitySubject(opts: {
  followUpAt?: unknown;
  nextAction?: unknown;
  title?: unknown;
}): string {
  const parts: string[] = [];
  const due = parseIsoDate(opts.followUpAt);
  if (due) parts.push(CRM_ACTIVITY_DUE_PREFIX + due);
  const next = textValue(opts.nextAction).replace(/\|/g, "/").slice(0, 160);
  if (next) parts.push(CRM_ACTIVITY_NEXT_PREFIX + next);
  const title = textValue(opts.title).replace(/\s*\|\s*/g, " ").slice(0, 120);
  if (title) parts.push(title);
  return parts.join(" | ");
}

export function displayCrmActivitySubject(subject: unknown, fallback = ""): string {
  const meta = parseCrmActivityMeta(subject);
  return meta.title || meta.nextAction || fallback;
}

export type SalesTodayItem = {
  id: string;
  date: string;
  overdue: boolean;
  entityType: string;
  entityId: string;
  name: string;
  href: string;
  nextAction: string;
  body: string;
};

export type SalesTodayList = {
  date: string;
  items: SalesTodayItem[];
  overdue: SalesTodayItem[];
  href: string;
};

export function buildSalesTodayList(opts: { today?: string; activities: CrmActivityNote[] }): SalesTodayList {
  const today = parseIsoDate(opts.today) || todayIso();
  const items: SalesTodayItem[] = [];
  const overdue: SalesTodayItem[] = [];
  for (let i = 0; i < opts.activities.length; i++) {
    const note = opts.activities[i];
    const meta = parseCrmActivityMeta(note.subject);
    const date = note.followUpAt || meta.followUpAt;
    if (!date) continue;
    const row: SalesTodayItem = {
      id: note.id,
      date: date,
      overdue: date < today,
      entityType: note.entityType,
      entityId: note.entityId,
      name: meta.title || note.entityName || note.entityId,
      href: note.href,
      nextAction: meta.nextAction,
      body: note.body,
    };
    if (date === today) items.push(row);
    else if (date < today) overdue.push(row);
  }
  function byName(a: SalesTodayItem, b: SalesTodayItem) {
    return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
  }
  items.sort(byName);
  overdue.sort(byName);
  return { date: today, items: items, overdue: overdue, href: CRM_TODAY_HREF };
}
