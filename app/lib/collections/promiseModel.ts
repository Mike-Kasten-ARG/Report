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
    followUpAt: requireFollowUpAt(opts.followUpAt != null ? opts.followUpAt : utcToday()),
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
  promises: Array<{ status: string; followUpAt: string; broken?: boolean }>,
  today?: string
): boolean {
  const list = Array.isArray(promises) ? promises : [];
  for (let i = 0; i < list.length; i++) {
    if (isOpenPromise(list[i].status, list[i].followUpAt, today)) return true;
  }
  return false;
}

export type PromiseCustomerSummary = {
  customerId: string;
  customerName: string;
  brokenPromiseCount: number;
  openPromiseCount: number;
  pauseChase: boolean;
};

/**
 * Letters worklist join: counts per customerId from collection_promises
 * (same table as PTP writes — not a parallel store).
 */
export function summarizePromisesByCustomer(
  promises: Array<{
    customerId: string;
    customerName?: string;
    status: string;
    followUpAt: string;
    broken?: boolean;
  }>,
  today?: string
): PromiseCustomerSummary[] {
  const list = Array.isArray(promises) ? promises : [];
  const byId: Record<
    string,
    { customerId: string; customerName: string; brokenPromiseCount: number; openPromiseCount: number }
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
      };
      order.push(customerId);
    }
    const bucket = byId[customerId];
    if (!bucket.customerName || bucket.customerName === customerId) {
      const name = String(row.customerName || "").trim();
      if (name) bucket.customerName = name;
    }
    if (isOpenPromise(row.status, row.followUpAt, today)) bucket.openPromiseCount += 1;
    else if (isPromiseBroken(row.status, row.followUpAt, today)) bucket.brokenPromiseCount += 1;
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
