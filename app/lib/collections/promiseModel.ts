/**
 * Promise-to-pay status helpers.
 * Due dates use Coder 4's shared `followUpAt` field (ISO date YYYY-MM-DD).
 */

import { FOLLOW_UP_AT_FIELD, localIsoDate, normalizeFollowUpAt } from "./followUp";

export { FOLLOW_UP_AT_FIELD, normalizeFollowUpAt };

export const PROMISE_STATUSES = ["open", "kept", "broken", "cancelled"] as const;
export type PromiseStatus = (typeof PROMISE_STATUSES)[number];

export function utcToday(): string {
  return localIsoDate();
}

export function parseFollowUpAt(value: unknown): string | null {
  return normalizeFollowUpAt(value);
}

export function requireFollowUpAt(value: unknown): string {
  const date = parseFollowUpAt(value);
  if (!date) throw new Error("followUpAt is required as an ISO date (YYYY-MM-DD)");
  return date;
}

export function parsePromiseStatus(value: unknown, fallback: PromiseStatus = "open"): PromiseStatus {
  const raw = String(value || "").trim().toLowerCase();
  for (let i = 0; i < PROMISE_STATUSES.length; i++) {
    if (PROMISE_STATUSES[i] === raw) return PROMISE_STATUSES[i];
  }
  return fallback;
}

/** Open promises whose followUpAt is before today are broken. Kept/cancelled stay as stored. */
export function isPromiseBroken(status: string, followUpAt: string, today?: string): boolean {
  const st = String(status || "").trim().toLowerCase();
  if (st === "broken") return true;
  if (st === "kept" || st === "cancelled") return false;
  const due = parseFollowUpAt(followUpAt);
  if (!due) return false;
  return due < (today || utcToday());
}

export function displayPromiseStatus(status: string, followUpAt: string, today?: string): PromiseStatus {
  if (isPromiseBroken(status, followUpAt, today) && parsePromiseStatus(status) === "open") return "broken";
  return parsePromiseStatus(status);
}

export function isOpenPromise(status: string, followUpAt: string, today?: string): boolean {
  return displayPromiseStatus(status, followUpAt, today) === "open";
}

/** Aging-derived Task List id for this customer (Coder 4). */
export function promiseTaskId(customerId: string): string {
  return "cust:" + String(customerId || "").trim();
}

export function parseInvoiceIds(value: unknown, extra?: unknown): string[] {
  const out: string[] = [];
  const seen: Record<string, boolean> = {};
  function add(raw: unknown) {
    const id = String(raw || "").trim().slice(0, 80);
    if (!id || seen[id]) return;
    seen[id] = true;
    out.push(id);
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) add(value[i]);
  } else if (typeof value === "string" && value.indexOf(",") >= 0) {
    const parts = value.split(",");
    for (let j = 0; j < parts.length; j++) add(parts[j]);
  } else {
    add(value);
  }
  add(extra);
  return out;
}

/** Neon jsonb may arrive as an array, a JSON string, or null. */
export function invoiceIdsFromDb(value: unknown, extra?: unknown): string[] {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed.charAt(0) === "[") {
      try {
        return parseInvoiceIds(JSON.parse(trimmed), extra);
      } catch {
        /* fall through */
      }
    }
  }
  return parseInvoiceIds(value, extra);
}

/** Pause chase while any promise is still open (not kept/cancelled/broken). */
export function pauseChaseFromPromises(
  promises: Array<{ status: string; followUpAt: string; broken?: boolean }>,
  today?: string
): boolean {
  const list = Array.isArray(promises) ? promises : [];
  for (let i = 0; i < list.length; i++) {
    if (isOpenPromise(list[i].status, list[i].followUpAt, today)) return true;
  }
  return false;
}

/** First transition to broken writes Coder 4 follow-up; later updates must not reset the date. */
export function shouldWriteBrokenFollowUp(storedBefore: string, storedAfter: string): boolean {
  return parsePromiseStatus(storedAfter) === "broken" && parsePromiseStatus(storedBefore) !== "broken";
}

export type PromiseCalendarItem = {
  id: string;
  customerId: string;
  customerName: string;
  invoiceNum: string | null;
  invoiceIds: string[];
  amount: number;
  followUpAt: string;
  status: PromiseStatus;
  broken: boolean;
  pauseChase: boolean;
  kind: "promise";
};

export function toPromiseCalendarItem(row: {
  id: string;
  customerId: string;
  customerName: string;
  invoiceNum?: string | null;
  invoiceIds?: string[];
  amount: number;
  followUpAt: string;
  status: string;
  broken?: boolean;
}): PromiseCalendarItem {
  const followUpAt = parseFollowUpAt(row.followUpAt) || "";
  const broken = row.broken === true || isPromiseBroken(row.status, followUpAt);
  const invoiceIds = Array.isArray(row.invoiceIds) ? row.invoiceIds : parseInvoiceIds(row.invoiceNum);
  return {
    id: row.id,
    customerId: row.customerId,
    customerName: row.customerName,
    invoiceNum: row.invoiceNum || invoiceIds[0] || null,
    invoiceIds: invoiceIds,
    amount: Number(row.amount) || 0,
    followUpAt: followUpAt,
    status: displayPromiseStatus(row.status, followUpAt),
    broken: broken,
    pauseChase: !broken && parsePromiseStatus(row.status) === "open",
    kind: "promise",
  };
}
