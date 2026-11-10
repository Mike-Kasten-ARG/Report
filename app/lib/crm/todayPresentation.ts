/**
 * Salesperson Today card labels — client-safe.
 * Navigation IDs stay on data attrs / links. The visible "#" is the warehouse
 * account number only (inform_customer_id / account_number). Primary copy is
 * customer, contact, phone, reason, opportunity, and due time from the CRM book.
 */

import { isJunkPlaceholder, polishCompanyName, polishPersonName, polishPhone } from "../format/quality";
import type { CrmFieldFollowUp } from "./fieldPath";

const CRM_TODAY_TZ = "America/New_York";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PREFIX_ID_RE = /^(opp-next:|opp:|act:|activity:|follow-up:|followup:)/i;
const OPP_SHORT_ID_RE = /^opp[-_]?[0-9a-f]{1,12}$/i;
const DIGITS_RE = /^\d{2,}$/;

export type CrmTodaySalespersonLabels = {
  customer: string;
  contact: string;
  phone: string;
  reason: string;
  opportunity: string;
  dueLabel: string;
  title: string;
};

export type CrmTodayLabelSource = {
  id?: string | null;
  kind?: string | null;
  type?: string | null;
  label?: string | null;
  title?: string | null;
  name?: string | null;
  subject?: string | null;
  body?: string | null;
  nextAction?: string | null;
  next_action?: string | null;
  accountName?: string | null;
  account_name?: string | null;
  opportunityName?: string | null;
  opportunity_name?: string | null;
  contactName?: string | null;
  contact_name?: string | null;
  phone?: string | null;
  phoneNumber?: string | null;
  phone_number?: string | null;
  accountCustNum?: string | null;
  accountId?: string | null;
  nteCustomerId?: string | null;
  opportunityId?: string | null;
  contactId?: string | null;
  contact_id?: string | null;
  followUpAt?: string | null;
  follow_up_at?: string | null;
  dueAt?: string | null;
  due_at?: string | null;
};

export function isCrmInternalId(value: unknown): boolean {
  const raw = String(value == null ? "" : value).trim();
  if (!raw) return true;
  if (isJunkPlaceholder(raw)) return true;
  if (UUID_RE.test(raw)) return true;
  if (PREFIX_ID_RE.test(raw)) return true;
  if (OPP_SHORT_ID_RE.test(raw)) return true;
  if (DIGITS_RE.test(raw)) return true;
  return false;
}

/** UUID, opp- id, or other opaque CRM key — never a warehouse account number. */
export function isCrmOpaqueAccountId(value: unknown): boolean {
  const raw = String(value == null ? "" : value).trim();
  if (!raw) return true;
  if (UUID_RE.test(raw)) return true;
  if (PREFIX_ID_RE.test(raw)) return true;
  if (OPP_SHORT_ID_RE.test(raw)) return true;
  return false;
}

/** Warehouse inform_customer_id / account_number. Empty for UUIDs and opp- ids. */
export function todayWarehouseAccountNumber(value: unknown): string {
  const raw = String(value == null ? "" : value).trim();
  if (!raw || isJunkPlaceholder(raw) || isCrmOpaqueAccountId(raw)) return "";
  return raw;
}

/** Stamp accountCustNum from the account book, never from a UUID accountId fallback. */
export function stampTodayAccountCustNum(opts: {
  informCustomerId?: string | null;
  accountNumber?: string | null;
  accountCustNum?: string | null;
  accountId?: string | null;
  nteCustomerId?: string | null;
}): string {
  void opts.accountId;
  void opts.nteCustomerId;
  return (
    todayWarehouseAccountNumber(opts.informCustomerId) ||
    todayWarehouseAccountNumber(opts.accountNumber) ||
    todayWarehouseAccountNumber(opts.accountCustNum) ||
    ""
  );
}

export function humanCrmLabel(value: unknown): string {
  const raw = String(value == null ? "" : value).trim();
  if (!raw || isCrmInternalId(raw)) return "";
  return raw;
}

export function humanCustomerName(value: unknown): string {
  return polishCompanyName(humanCrmLabel(value));
}

export function humanContactName(value: unknown): string {
  return polishPersonName(humanCrmLabel(value));
}

export function humanPhoneLabel(value: unknown): string {
  const raw = String(value == null ? "" : value).trim();
  if (!raw || isJunkPlaceholder(raw)) return "";
  return polishPhone(raw);
}

function firstHuman(values: unknown[], polish?: (value: unknown) => string): string {
  for (let i = 0; i < values.length; i++) {
    const next = polish ? polish(values[i]) : humanCrmLabel(values[i]);
    if (next) return next;
  }
  return "";
}

export function todayFollowUpReason(row: CrmTodayLabelSource): string {
  return firstHuman([row.nextAction, row.next_action, row.body, row.subject]);
}

export function isDateOnlyStamp(value: unknown): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value == null ? "" : value).trim());
}

function isoStamp(value: unknown): string {
  if (value instanceof Date && !isNaN(value.getTime())) return value.toISOString();
  const d = new Date(String(value || ""));
  if (!isNaN(d.getTime())) return d.toISOString();
  return "";
}

function nyDateKey(value: unknown): string {
  const raw = String(value == null ? "" : value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  if (/^\d{4}-\d{2}-\d{2}T/.test(raw)) {
    const iso = isoStamp(raw);
    if (iso) {
      return new Intl.DateTimeFormat("en-CA", {
        timeZone: CRM_TODAY_TZ,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date(iso));
    }
    return raw.slice(0, 10);
  }
  const iso = isoStamp(raw);
  if (!iso) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: CRM_TODAY_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

function formatDay(value: unknown): string {
  const key = nyDateKey(value);
  if (!key) return "—";
  const d = new Date(key + "T12:00:00.000Z");
  if (isNaN(d.getTime())) return key;
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(d);
}

function todayKey(now?: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: CRM_TODAY_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now || new Date());
}

export function formatTodayDueLabel(value: unknown, now?: Date): string {
  const raw = String(value == null ? "" : value).trim();
  const day = nyDateKey(raw);
  if (!day) return "—";
  const dayLabel = day === todayKey(now) ? "Today" : formatDay(day);
  if (!raw || isDateOnlyStamp(raw)) return dayLabel;
  const iso = isoStamp(raw);
  if (!iso) return dayLabel;
  const time = new Intl.DateTimeFormat("en-US", {
    timeZone: CRM_TODAY_TZ,
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
  if (!time) return dayLabel;
  return dayLabel + " · " + time;
}

export function todayItemTitle(row: CrmTodayLabelSource): string {
  return todaySalespersonLabels(row).title;
}

export function todaySalespersonLabels(row: CrmTodayLabelSource, now?: Date): CrmTodaySalespersonLabels {
  const customer = firstHuman([row.accountName, row.account_name], humanCustomerName);
  const opportunity = firstHuman([row.opportunityName, row.opportunity_name, row.name], humanCustomerName);
  const contact = firstHuman([row.contactName, row.contact_name], humanContactName);
  const phone = firstHuman([row.phone, row.phoneNumber, row.phone_number], humanPhoneLabel);
  const reason = todayFollowUpReason(row);
  const dueLabel = formatTodayDueLabel(row.dueAt || row.due_at || row.followUpAt || row.follow_up_at, now);
  const namedTitle = firstHuman([row.title, row.subject], humanCustomerName);
  const title = customer || opportunity || contact || namedTitle || "Follow-up";
  return {
    customer: customer,
    contact: contact,
    phone: phone,
    reason: reason,
    opportunity: opportunity,
    dueLabel: dueLabel,
    title: title,
  };
}

export function applyTodaySalespersonLabels<T extends CrmTodayLabelSource>(
  row: T,
  labels?: Partial<CrmTodayLabelSource> | null
): T & {
  title: string;
  accountName: string;
  opportunityName: string;
  contactName: string;
  phone: string;
  nextAction: string;
} {
  const merged: CrmTodayLabelSource = { ...row, ...(labels || {}) };
  const view = todaySalespersonLabels(merged);
  const nextAction = humanCrmLabel(merged.nextAction) || humanCrmLabel(merged.next_action) || view.reason;
  return {
    ...row,
    title: view.title,
    accountName: view.customer,
    opportunityName: view.opportunity,
    contactName: view.contact,
    phone: view.phone,
    nextAction: nextAction,
    next_action: nextAction,
  };
}

export function todayKindChip(row: Pick<CrmTodayLabelSource, "kind" | "type" | "label">): string {
  const label = humanCrmLabel(row.label);
  if (label) return label;
  const raw = String(row.kind || row.type || "")
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  if (raw === "call" || raw === "phone" || raw === "call_log") return "Call";
  if (raw === "email" || raw === "mail") return "Email";
  if (raw === "note" || raw === "notes") return "Note";
  return "Follow-up";
}

export function todayCardSecondaryId(row: Pick<CrmTodayLabelSource, "accountCustNum" | "accountId" | "nteCustomerId">): string {
  const candidates = [row.accountCustNum, row.accountId, row.nteCustomerId];
  for (let i = 0; i < candidates.length; i++) {
    const next = todayWarehouseAccountNumber(candidates[i]);
    if (next) return next;
  }
  return "";
}

export function followUpWithSalespersonLabels(row: CrmFieldFollowUp, labels?: Partial<CrmTodayLabelSource> | null): CrmFieldFollowUp {
  const stamped = applyTodaySalespersonLabels(row, labels);
  return {
    ...row,
    title: stamped.title,
    accountName: stamped.accountName,
    opportunityName: stamped.opportunityName,
    contactName: stamped.contactName,
    phone: stamped.phone,
    nextAction: stamped.nextAction,
    body: row.body,
  };
}
