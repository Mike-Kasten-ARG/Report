/**
 * Mobile field-sales polish — client-safe.
 * Route list, tap-to-call, voice notes, visit outcomes, and next follow-up dates.
 * Call / Log / Reschedule / Open stay the same book actions as Today.
 * Persist through existing CRM activities / next_action APIs. No commissions. No NTE_* ALTER.
 */

import { crmAccountHref } from "./accountsRoutes";
import type { CrmAccount } from "./accountsModel";
import {
  formatFieldMiles,
  localIsoDate,
  parseIsoDateParam,
  type CrmFieldActivityType,
  type CrmFieldFollowUp,
} from "./fieldPath";
import { CRM_ACCOUNTS_HREF, CRM_ROUTE_HREF, CRM_TODAY_HREF } from "./nav";

export { CRM_ROUTE_HREF };
export const CRM_ROUTE_API_TODAY = "/api/crm/today";
export const CRM_FIELD_SALES_QUEUE_KEY = "askmike.crm.fieldSalesQueue";
export const CRM_ROUTE_NEARBY_LIMIT = 12;
export const CRM_VOICE_NOTE_SUBJECT = "Voice note";

export const CRM_FIELD_QUICK_ACTIONS_SLOT = "field-quick-actions";
export const CRM_FIELD_STICKY_SLOT = "field-sticky-actions";
export const CRM_FIELD_QUICK_ACTION_LABELS = ["Call", "Log", "Reschedule", "Open"] as const;

/** Two equal columns on a phone; wrap in a row from sm up so desktop cards stay compact. */
export const CRM_FIELD_ACTION_GRID_CLASS = "grid min-w-0 grid-cols-2 gap-2 sm:flex sm:flex-wrap";

/** 44px tap target, full-width in the phone grid, auto-width on desktop. */
export const CRM_FIELD_ACTION_CLASS =
  "inline-flex min-h-11 w-full items-center justify-center px-3 text-sm sm:w-auto";

export function crmRouteHref(opts?: { date?: string | null }): string {
  const date = parseIsoDateParam(opts && opts.date);
  return date ? CRM_ROUTE_HREF + "?date=" + encodeURIComponent(date) : CRM_ROUTE_HREF;
}

export function crmTelHref(phone: unknown): string {
  const raw = String(phone == null ? "" : phone).replace(/[^\d+]/g, "");
  if (!raw) return "";
  if (raw === "+") return "";
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 7) return "";
  return raw.charAt(0) === "+" ? "tel:" + raw : "tel:" + digits;
}

export function crmFieldOpenLabel(kind: "account" | "opportunity" | "contacts" | "record"): string {
  if (kind === "account") return "Open account";
  if (kind === "opportunity") return "Open";
  if (kind === "contacts") return "Open";
  return "Open";
}

export const CRM_VISIT_OUTCOME_IDS = [
  "spoke",
  "voicemail",
  "no_answer",
  "not_in",
  "quote",
  "next_step",
  "not_interested",
  "follow_up",
] as const;

export type CrmVisitOutcomeId = (typeof CRM_VISIT_OUTCOME_IDS)[number];

export type CrmVisitOutcome = {
  id: CrmVisitOutcomeId;
  label: string;
  days: number | null;
  type: CrmFieldActivityType;
  nextAction: string;
};

export const CRM_VISIT_OUTCOMES: CrmVisitOutcome[] = [
  { id: "spoke", label: "Spoke", days: 7, type: "call", nextAction: "Follow up after visit" },
  { id: "voicemail", label: "Left voicemail", days: 2, type: "call", nextAction: "Try again after voicemail" },
  { id: "no_answer", label: "No answer", days: 1, type: "call", nextAction: "Call again" },
  { id: "not_in", label: "Not in", days: 3, type: "note", nextAction: "Stop back" },
  { id: "quote", label: "Quote requested", days: 3, type: "note", nextAction: "Send quote" },
  { id: "next_step", label: "Next step booked", days: 7, type: "note", nextAction: "Keep the next step" },
  { id: "not_interested", label: "Not interested", days: null, type: "note", nextAction: "" },
  { id: "follow_up", label: "Need follow-up", days: 7, type: "note", nextAction: "Follow up" },
];

function text(value: unknown, fallback = ""): string {
  const out = String(value == null ? "" : value).trim();
  return out || fallback;
}

export function isCrmVisitOutcomeId(value: unknown): value is CrmVisitOutcomeId {
  return CRM_VISIT_OUTCOME_IDS.indexOf(text(value) as CrmVisitOutcomeId) >= 0;
}

export function parseCrmVisitOutcomeId(value: unknown, fallback: CrmVisitOutcomeId = "spoke"): CrmVisitOutcomeId {
  const raw = text(value);
  return isCrmVisitOutcomeId(raw) ? raw : fallback;
}

export function crmVisitOutcome(value: unknown): CrmVisitOutcome {
  const id = parseCrmVisitOutcomeId(value);
  for (let i = 0; i < CRM_VISIT_OUTCOMES.length; i++) {
    if (CRM_VISIT_OUTCOMES[i].id === id) return CRM_VISIT_OUTCOMES[i];
  }
  return CRM_VISIT_OUTCOMES[0];
}

export function addCalendarDays(isoDate: string, days: number, now?: Date): string {
  const raw = parseIsoDateParam(isoDate, localIsoDate(now));
  const parts = raw.split("-");
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  if (!y || !m || !d) return raw;
  const next = new Date(Date.UTC(y, m - 1, d + days));
  if (isNaN(next.getTime())) return raw;
  return next.toISOString().slice(0, 10);
}

export function nextFollowUpFromOutcome(outcomeId: unknown, today?: string, now?: Date): string {
  const outcome = crmVisitOutcome(outcomeId);
  if (outcome.days == null) return "";
  return addCalendarDays(today || localIsoDate(now), outcome.days, now);
}

export function visitOutcomeBody(outcomeId: unknown, note?: string): string {
  const outcome = crmVisitOutcome(outcomeId);
  const extra = text(note);
  return extra ? "Visit outcome: " + outcome.label + "\n" + extra : "Visit outcome: " + outcome.label;
}

export function visitOutcomeSubject(outcomeId: unknown): string {
  return "Visit — " + crmVisitOutcome(outcomeId).label;
}

export function voiceNoteBody(transcript?: string, durationSec?: number): string {
  const spoken = text(transcript);
  const seconds = Number(durationSec);
  const timed = Number.isFinite(seconds) && seconds > 0 ? " (" + formatVoiceDuration(seconds) + ")" : "";
  if (spoken) return CRM_VOICE_NOTE_SUBJECT + timed + "\n" + spoken;
  return CRM_VOICE_NOTE_SUBJECT + timed + " — no transcript on this device.";
}

export function formatVoiceDuration(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds) : 0;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return String(mins) + ":" + String(secs).padStart(2, "0");
}

export type CrmRouteStopSource = "today" | "nearby";

export type CrmRouteStop = {
  id: string;
  source: CrmRouteStopSource;
  stopNumber: number;
  accountId: string;
  accountName: string;
  phone: string;
  opportunityId: string;
  opportunityName: string;
  nextAction: string;
  contactName: string;
  href: string;
  distanceMiles?: number | null;
  followUp?: CrmFieldFollowUp;
};

export function accountKeys(account: Pick<CrmAccount, "nteCustomerId" | "informCustomerId" | "accountNumber">): string[] {
  return [account.nteCustomerId, account.informCustomerId, account.accountNumber]
    .map(function (value) {
      return text(value);
    })
    .filter(Boolean);
}

export function composeRouteStops(opts: {
  followUps: CrmFieldFollowUp[];
  nearbyAccounts?: CrmAccount[] | null;
  nearMe?: boolean;
  nearbyLimit?: number;
}): CrmRouteStop[] {
  const seen: Record<string, true> = {};
  const stops: CrmRouteStop[] = [];
  const followUps = opts.followUps || [];
  for (let i = 0; i < followUps.length; i++) {
    const row = followUps[i];
    const accountId = text(row.accountId);
    if (accountId) seen[accountId] = true;
    stops.push({
      id: "today:" + row.id,
      source: "today",
      stopNumber: 0,
      accountId: accountId,
      accountName: text(row.accountName),
      phone: text(row.phone),
      opportunityId: text(row.opportunityId),
      opportunityName: text(row.opportunityName),
      nextAction: text(row.nextAction || row.body),
      contactName: text(row.contactName),
      href: text(row.href, accountId ? crmAccountHref(accountId) : CRM_TODAY_HREF),
      distanceMiles: row.distanceMiles,
      followUp: row,
    });
  }

  const nearby = opts.nearbyAccounts || [];
  const cap = opts.nearbyLimit == null ? CRM_ROUTE_NEARBY_LIMIT : opts.nearbyLimit;
  let added = 0;
  for (let i = 0; i < nearby.length && added < cap; i++) {
    const account = nearby[i];
    const keys = accountKeys(account);
    let already = false;
    for (let k = 0; k < keys.length; k++) {
      if (seen[keys[k]]) {
        already = true;
        break;
      }
    }
    if (already) continue;
    for (let k = 0; k < keys.length; k++) seen[keys[k]] = true;
    added += 1;
    stops.push({
      id: "nearby:" + account.nteCustomerId,
      source: "nearby",
      stopNumber: 0,
      accountId: account.nteCustomerId,
      accountName: text(account.name),
      phone: text(account.phone),
      opportunityId: "",
      opportunityName: "",
      nextAction: "",
      contactName: "",
      href: crmAccountHref(account.nteCustomerId) || CRM_ACCOUNTS_HREF,
      distanceMiles: account.distanceMiles,
    });
  }

  if (opts.nearMe) {
    stops.sort(function (a, b) {
      const aMiles = a.distanceMiles == null || !Number.isFinite(a.distanceMiles) ? Number.POSITIVE_INFINITY : a.distanceMiles;
      const bMiles = b.distanceMiles == null || !Number.isFinite(b.distanceMiles) ? Number.POSITIVE_INFINITY : b.distanceMiles;
      if (aMiles !== bMiles) return aMiles - bMiles;
      if (a.source !== b.source) return a.source === "today" ? -1 : 1;
      return (a.accountName || "").localeCompare(b.accountName || "");
    });
  }

  return stops.map(function (stop, index) {
    return { ...stop, stopNumber: index + 1 };
  });
}

export function routeStopKindLabel(stop: Pick<CrmRouteStop, "source" | "distanceMiles">): string {
  const miles = formatFieldMiles(stop.distanceMiles);
  if (stop.source === "nearby") return miles && miles !== "—" ? "Nearby · " + miles : "Nearby";
  return miles && miles !== "—" ? "Today · " + miles : "Today";
}

export function routeEmptyCopy(): { title: string; body: string } {
  return {
    title: "No stops on the route yet",
    body: "Today’s follow-ups land here. Turn on Near me to add the closest accounts from your book.",
  };
}

export type CrmFieldSalesQueuedWrite = {
  id: string;
  kind: "voice" | "outcome" | "complete" | "reschedule";
  accountId?: string;
  accountName?: string;
  opportunityId?: string;
  opportunityName?: string;
  activityId?: string;
  type: CrmFieldActivityType;
  body: string;
  subject?: string;
  followUpAt?: string;
  nextAction?: string;
  createdAt: string;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export function parseFieldSalesQueuedWrite(value: unknown): CrmFieldSalesQueuedWrite | null {
  const row = asRecord(value);
  if (!row) return null;
  const id = text(row.id);
  const kind = text(row.kind);
  const type = text(row.type);
  const body = text(row.body);
  if (!id || (kind !== "voice" && kind !== "outcome" && kind !== "complete" && kind !== "reschedule")) return null;
  if (type !== "call" && type !== "email" && type !== "note") return null;
  if (!body) return null;
  return {
    id: id,
    kind: kind,
    accountId: text(row.accountId) || undefined,
    accountName: text(row.accountName) || undefined,
    opportunityId: text(row.opportunityId) || undefined,
    opportunityName: text(row.opportunityName) || undefined,
    activityId: text(row.activityId) || undefined,
    type: type,
    body: body,
    subject: text(row.subject) || undefined,
    followUpAt: parseIsoDateParam(row.followUpAt) || undefined,
    nextAction: text(row.nextAction) || undefined,
    createdAt: text(row.createdAt, new Date(0).toISOString()),
  };
}

export function parseFieldSalesQueue(value: unknown): CrmFieldSalesQueuedWrite[] {
  const raw = Array.isArray(value) ? value : [];
  const out: CrmFieldSalesQueuedWrite[] = [];
  const seen: Record<string, true> = {};
  for (let i = 0; i < raw.length; i++) {
    const mapped = parseFieldSalesQueuedWrite(raw[i]);
    if (!mapped || seen[mapped.id]) continue;
    seen[mapped.id] = true;
    out.push(mapped);
  }
  return out;
}

export function enqueueFieldSalesWrite(
  queue: CrmFieldSalesQueuedWrite[],
  write: CrmFieldSalesQueuedWrite
): CrmFieldSalesQueuedWrite[] {
  const next = parseFieldSalesQueue(queue);
  const mapped = parseFieldSalesQueuedWrite(write);
  if (!mapped) return next;
  for (let i = 0; i < next.length; i++) {
    if (next[i].id === mapped.id) {
      next[i] = mapped;
      return next;
    }
  }
  next.push(mapped);
  return next;
}

export function dequeueFieldSalesWrite(queue: CrmFieldSalesQueuedWrite[], id: string): CrmFieldSalesQueuedWrite[] {
  const key = text(id);
  return parseFieldSalesQueue(queue).filter(function (row) {
    return row.id !== key;
  });
}
