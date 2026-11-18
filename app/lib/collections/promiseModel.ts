/**
 * Promise-to-pay status helpers.
 * Next follow-up uses Coder 2/4 shared `followUpAt` (ISO date YYYY-MM-DD).
 * Promised pay date is a separate field (`promisedAt`) — do not rename followUpAt.
 */

import { nyCalendarIso } from "../years";
import { FOLLOW_UP_AT_FIELD, normalizeFollowUpAt } from "./followUp";

export { FOLLOW_UP_AT_FIELD, normalizeFollowUpAt };

export const PROMISE_STATUSES = ["open", "kept", "broken", "cancelled"] as const;
export type PromiseStatus = (typeof PROMISE_STATUSES)[number];

const PENDING_ALIASES: Record<string, true> = { pending: true, open: true, waiting: true };

/** America/New_York calendar day. Not UTC. */
export function nyToday(now?: Date): string {
  return nyCalendarIso(now);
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
  if (PENDING_ALIASES[raw]) return "open";
  for (let i = 0; i < PROMISE_STATUSES.length; i++) {
    if (PROMISE_STATUSES[i] === raw) return PROMISE_STATUSES[i];
  }
  return fallback;
}

/** Open promises whose promised date (else followUpAt) is before today are broken. */
export function isPromiseBroken(status: string, followUpAt: string, today?: string, promisedAt?: string): boolean {
  const st = String(status || "").trim().toLowerCase();
  if (st === "broken") return true;
  if (st === "kept" || st === "cancelled") return false;
  const due = parseFollowUpAt(promisedAt) || parseFollowUpAt(followUpAt);
  if (!due) return false;
  return due < (today || nyToday());
}

export function displayPromiseStatus(
  status: string,
  followUpAt: string,
  today?: string,
  promisedAt?: string
): PromiseStatus {
  if (isPromiseBroken(status, followUpAt, today, promisedAt) && parsePromiseStatus(status) === "open") return "broken";
  return parsePromiseStatus(status);
}

export function isOpenPromise(status: string, followUpAt: string, today?: string, promisedAt?: string): boolean {
  return displayPromiseStatus(status, followUpAt, today, promisedAt) === "open";
}

/**
 * Same CollectionTask.id as `taskFromArAgingRow` (`cust:<customerKey>`).
 * Letters may pass a raw cust_num or an already-prefixed task id.
 */
export function promiseTaskId(customerId: string): string {
  let key = String(customerId || "").trim();
  if (key.slice(0, 5).toLowerCase() === "cust:") key = key.slice(5).trim();
  return "cust:" + key;
}

export type BrokenPromiseFollowUp = {
  taskId: string;
  followUpAt: string;
  source: "promise";
};

/**
 * Calendar write for a broken PTP. Persists via Coder 4
 * `upsertFollowUp` in followUpStore.ts (LIVE #118) — not a second store.
 * PATCH /api/collections/tasks is the HTTP shape but hardcodes source "task";
 * broken PTP must pass source "promise".
 */
export function brokenPromiseFollowUp(opts: { customerId: string; followUpAt?: unknown }): BrokenPromiseFollowUp {
  return {
    taskId: promiseTaskId(opts.customerId),
    followUpAt: requireFollowUpAt(opts.followUpAt != null ? opts.followUpAt : nyToday()),
    source: "promise",
  };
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
  promises: Array<{ status: string; followUpAt: string; promisedAt?: string; broken?: boolean }>,
  today?: string
): boolean {
  const list = Array.isArray(promises) ? promises : [];
  for (let i = 0; i < list.length; i++) {
    if (isOpenPromise(list[i].status, list[i].followUpAt, today, list[i].promisedAt)) return true;
  }
  return false;
}

export type PromiseCustomerSummary = {
  customerId: string;
  customerName: string;
  brokenPromiseCount: number;
  openPromiseCount: number;
  pauseChase: boolean;
  /** Remaining $ on pending (open) PTP. Coder 5 may read; do not dual-write PTP. */
  remainingAmount: number;
  /** Remaining $ on broken PTP. */
  brokenRemainingAmount: number;
  latestPromisedAt: string | null;
  latestFollowUpAt: string | null;
};

function moneyOrAmount(row: { remainingAmount?: number; amount?: number }): number {
  if (row.remainingAmount != null && Number.isFinite(Number(row.remainingAmount))) {
    return Number(row.remainingAmount);
  }
  return Number(row.amount) || 0;
}

function minDate(current: string | null, next: string | null): string | null {
  if (!next) return current;
  if (!current) return next;
  return next < current ? next : current;
}

/**
 * Letters / collector-queue join: counts per customerId from collection_promises
 * (same table as PTP writes — not a parallel store). Coder 5 reads brokenPromiseCount.
 */
export function summarizePromisesByCustomer(
  promises: Array<{
    customerId: string;
    customerName?: string;
    status: string;
    followUpAt: string;
    promisedAt?: string;
    amount?: number;
    remainingAmount?: number;
    broken?: boolean;
  }>,
  today?: string
): PromiseCustomerSummary[] {
  const list = Array.isArray(promises) ? promises : [];
  const byId: Record<
    string,
    {
      customerId: string;
      customerName: string;
      brokenPromiseCount: number;
      openPromiseCount: number;
      remainingAmount: number;
      brokenRemainingAmount: number;
      latestPromisedAt: string | null;
      latestFollowUpAt: string | null;
    }
  > = {};
  const order: string[] = [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    const customerId = String(row.customerId || "").trim();
    if (!customerId) continue;
    if (!byId[customerId]) {
      byId[customerId] = {
        customerId: customerId,
        customerName: String(row.customerName || customerId).trim() || customerId,
        brokenPromiseCount: 0,
        openPromiseCount: 0,
        remainingAmount: 0,
        brokenRemainingAmount: 0,
        latestPromisedAt: null,
        latestFollowUpAt: null,
      };
      order.push(customerId);
    }
    const bucket = byId[customerId];
    if (!bucket.customerName || bucket.customerName === customerId) {
      const name = String(row.customerName || "").trim();
      if (name) bucket.customerName = name;
    }
    const remaining = moneyOrAmount(row);
    const promisedAt = parseFollowUpAt(row.promisedAt) || null;
    const followUpAt = parseFollowUpAt(row.followUpAt) || null;
    bucket.latestPromisedAt = minDate(bucket.latestPromisedAt, promisedAt || followUpAt);
    bucket.latestFollowUpAt = minDate(bucket.latestFollowUpAt, followUpAt);
    if (isOpenPromise(row.status, row.followUpAt, today, row.promisedAt)) {
      bucket.openPromiseCount += 1;
      bucket.remainingAmount += remaining;
    } else if (isPromiseBroken(row.status, row.followUpAt, today, row.promisedAt)) {
      bucket.brokenPromiseCount += 1;
      bucket.brokenRemainingAmount += remaining;
    }
  }
  const out: PromiseCustomerSummary[] = [];
  for (let j = 0; j < order.length; j++) {
    const row = byId[order[j]];
    out.push({
      customerId: row.customerId,
      customerName: row.customerName,
      brokenPromiseCount: row.brokenPromiseCount,
      openPromiseCount: row.openPromiseCount,
      pauseChase: row.openPromiseCount > 0,
      remainingAmount: row.remainingAmount,
      brokenRemainingAmount: row.brokenRemainingAmount,
      latestPromisedAt: row.latestPromisedAt,
      latestFollowUpAt: row.latestFollowUpAt,
    });
  }
  return out;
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
  promisedAt?: string;
  status: string;
  broken?: boolean;
  today?: string;
}): PromiseCalendarItem {
  const followUpAt = parseFollowUpAt(row.followUpAt) || "";
  const promisedAt = parseFollowUpAt(row.promisedAt) || undefined;
  const broken = row.broken === true || isPromiseBroken(row.status, followUpAt, row.today, promisedAt);
  const invoiceIds = Array.isArray(row.invoiceIds) ? row.invoiceIds : parseInvoiceIds(row.invoiceNum);
  return {
    id: row.id,
    customerId: row.customerId,
    customerName: row.customerName,
    invoiceNum: row.invoiceNum || invoiceIds[0] || null,
    invoiceIds: invoiceIds,
    amount: Number(row.amount) || 0,
    followUpAt: followUpAt,
    status: displayPromiseStatus(row.status, followUpAt, row.today, promisedAt),
    broken: broken,
    pauseChase: !broken && parsePromiseStatus(row.status) === "open",
    kind: "promise",
  };
}
