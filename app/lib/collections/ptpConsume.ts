/**
 * Collector-ownership consume parsers for Coder 3 PTP (#326).
 *
 * Reads only:
 *   GET /api/collections/promises/summary  → broken/open counts, pauseChase, remaining $
 *   GET /api/collections/promises?broken=true → brokenPromises[]
 *   GET /api/collections/promises?customerId= → promises + history[]
 *
 * Parsers stay store-free so unit tests do not load Neon. Server load lives
 * in ptpLoad.ts (same store functions the GET routes call). Never write
 * collection_promises from this lane.
 */

import { parseNoteType } from "./noteModel";
import {
  COLLECTIONS_PTP_API,
  COLLECTIONS_PTP_SUMMARY_API,
  type CollectionsPtpHistoryRow,
  type CollectionsPtpRow,
} from "./ptpContract";

export { COLLECTIONS_PTP_API, COLLECTIONS_PTP_SUMMARY_API };

export type CollectionsPtpSummary = {
  customerId: string;
  customerName: string;
  brokenPromiseCount: number;
  openPromiseCount: number;
  pauseChase: boolean;
  remainingAmount: number;
  brokenRemainingAmount: number;
  latestPromisedAt: string | null;
  latestFollowUpAt: string | null;
};

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

function money(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function int(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function invoiceIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (let i = 0; i < value.length; i++) {
    const id = text(value[i]);
    if (id) out.push(id);
  }
  return out;
}

/** Defensive row for published PTP payloads — does not write collection_promises. */
export function consumePtpRow(value: unknown): CollectionsPtpRow {
  const row = asRecord(value) || {};
  const followUpAt = text(row.followUpAt || row.follow_up_at);
  const amount = money(row.amount);
  const remaining =
    row.remainingAmount == null || row.remainingAmount === "" ? amount : money(row.remainingAmount);
  return {
    id: text(row.id),
    customerId: text(row.customerId || row.customer_id),
    customerName: text(row.customerName || row.customer_name) || text(row.customerId || row.customer_id),
    invoiceIds: invoiceIds(row.invoiceIds || row.invoice_ids),
    amount: amount,
    promisedAt: text(row.promisedAt || row.promised_at) || followUpAt,
    followUpAt: followUpAt,
    paidAmount: money(row.paidAmount),
    remainingAmount: remaining,
    status: (text(row.status) || "open") as CollectionsPtpRow["status"],
    broken: row.broken === true,
    updatedAt: text(row.updatedAt || row.updated_at),
  };
}

export function emptyPtpSummary(customerId: string): CollectionsPtpSummary {
  return {
    customerId: customerId,
    customerName: customerId,
    brokenPromiseCount: 0,
    openPromiseCount: 0,
    pauseChase: false,
    remainingAmount: 0,
    brokenRemainingAmount: 0,
    latestPromisedAt: null,
    latestFollowUpAt: null,
  };
}

export function parsePtpSummaryRow(value: unknown): CollectionsPtpSummary | null {
  const row = asRecord(value);
  if (!row) return null;
  const customerId = text(row.customerId || row.customer_id || row.custNum);
  if (!customerId) return null;
  return {
    customerId: customerId,
    customerName: text(row.customerName || row.customer_name) || customerId,
    brokenPromiseCount: int(row.brokenPromiseCount),
    openPromiseCount: int(row.openPromiseCount),
    pauseChase: row.pauseChase === true,
    remainingAmount: money(row.remainingAmount),
    brokenRemainingAmount: money(row.brokenRemainingAmount),
    latestPromisedAt: text(row.latestPromisedAt) || null,
    latestFollowUpAt: text(row.latestFollowUpAt) || null,
  };
}

/** Parse GET /api/collections/promises/summary `{ customers, byCustomerId }`. */
export function parsePtpSummaryPayload(payload: unknown): {
  customers: CollectionsPtpSummary[];
  byCustomerId: Record<string, CollectionsPtpSummary>;
} {
  const wrapped = asRecord(payload) || {};
  const byCustomerId: Record<string, CollectionsPtpSummary> = {};
  const customers: CollectionsPtpSummary[] = [];
  const map = asRecord(wrapped.byCustomerId);
  if (map) {
    const keys = Object.keys(map);
    for (let i = 0; i < keys.length; i++) {
      const parsed = parsePtpSummaryRow({ customerId: keys[i], ...asRecord(map[keys[i]]) });
      if (!parsed) continue;
      byCustomerId[parsed.customerId] = parsed;
    }
  }
  const list = Array.isArray(wrapped.customers) ? wrapped.customers : [];
  for (let j = 0; j < list.length; j++) {
    const parsed = parsePtpSummaryRow(list[j]);
    if (!parsed) continue;
    byCustomerId[parsed.customerId] = parsed;
  }
  const ids = Object.keys(byCustomerId);
  for (let k = 0; k < ids.length; k++) customers.push(byCustomerId[ids[k]]);
  return { customers: customers, byCustomerId: byCustomerId };
}

/** Prefer published `brokenPromises[]`; fall back to `promises[]` + broken flag. */
export function parseBrokenPromisesPayload(payload: unknown): CollectionsPtpRow[] {
  const wrapped = asRecord(payload);
  if (wrapped && Array.isArray(wrapped.brokenPromises)) {
    const out: CollectionsPtpRow[] = [];
    for (let i = 0; i < wrapped.brokenPromises.length; i++) {
      out.push(consumePtpRow(wrapped.brokenPromises[i]));
    }
    return out;
  }
  const list = wrapped && Array.isArray(wrapped.promises) ? wrapped.promises : Array.isArray(payload) ? payload : [];
  const out: CollectionsPtpRow[] = [];
  for (let i = 0; i < list.length; i++) {
    const row = consumePtpRow(list[i]);
    if (row.broken) out.push(row);
  }
  return out;
}

export function parsePtpHistoryPayload(payload: unknown): CollectionsPtpHistoryRow[] {
  const wrapped = asRecord(payload);
  const list = wrapped && Array.isArray(wrapped.history) ? wrapped.history : Array.isArray(payload) ? payload : [];
  const out: CollectionsPtpHistoryRow[] = [];
  for (let i = 0; i < list.length; i++) {
    const row = asRecord(list[i]);
    if (!row) continue;
    const customerId = text(row.customerId || row.customer_id);
    const body = text(row.body);
    if (!customerId && !body) continue;
    out.push({
      id: text(row.id),
      customerId: customerId,
      promiseId: text(row.promiseId) || null,
      noteType: parseNoteType(row.noteType, "promise_note"),
      body: body,
      createdAt: text(row.createdAt),
      createdBy: text(row.createdBy) || null,
    });
  }
  return out;
}

export function ptpRemaining(row: { remainingAmount?: unknown; amount?: unknown }): number {
  if (row.remainingAmount != null && row.remainingAmount !== "") return money(row.remainingAmount);
  return money(row.amount);
}

export type CollectorPtpBook = {
  summaries: CollectionsPtpSummary[];
  byCustomerId: Record<string, CollectionsPtpSummary>;
  promises: CollectionsPtpRow[];
  brokenPromises: CollectionsPtpRow[];
  history: CollectionsPtpHistoryRow[];
};

export function emptyCollectorPtpBook(): CollectorPtpBook {
  return { summaries: [], byCustomerId: {}, promises: [], brokenPromises: [], history: [] };
}
