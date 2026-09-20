/**
 * Collector-ownership consume parsers for Coder 3 disputes (#329).
 *
 * Reads only GET /api/collections/exceptions/summary:
 *   customers / byCustomerId / openExceptions[] / counts
 *
 * Parsers stay store-free. Server load lives in exceptionLoad.ts
 * (same loadExceptionSummaries the GET route calls). Never write
 * collection_exceptions from this lane.
 */

import {
  COLLECTIONS_EXCEPTIONS_SUMMARY_API,
  type CollectionsExceptionRow,
  type CollectionsExceptionSummary,
} from "./exceptionContract";
import { parseExceptionStatus, parseExceptionType } from "./exceptionModel";

export { COLLECTIONS_EXCEPTIONS_SUMMARY_API };
export type { CollectionsExceptionRow, CollectionsExceptionSummary };

export type ExceptionSummaryCounts = {
  open: number;
  inReview: number;
  resolved: number;
  cancelled: number;
  total: number;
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

export function emptyExceptionCounts(): ExceptionSummaryCounts {
  return { open: 0, inReview: 0, resolved: 0, cancelled: 0, total: 0 };
}

export function parseExceptionSummaryRow(value: unknown): CollectionsExceptionSummary | null {
  const row = asRecord(value);
  if (!row) return null;
  const customerId = text(row.customerId || row.customer_id || row.custNum);
  if (!customerId) return null;
  const types: CollectionsExceptionSummary["types"] = [];
  const rawTypes = Array.isArray(row.types) ? row.types : [];
  for (let i = 0; i < rawTypes.length; i++) {
    const t = text(rawTypes[i]);
    if (t) types.push(t as CollectionsExceptionSummary["types"][number]);
  }
  return {
    customerId: customerId,
    customerName: text(row.customerName || row.customer_name) || customerId,
    openExceptionCount: int(row.openExceptionCount),
    inReviewCount: int(row.inReviewCount),
    resolvedCount: int(row.resolvedCount),
    cancelledCount: int(row.cancelledCount),
    excludeFromAging: row.excludeFromAging === true,
    excludeFromChase: row.excludeFromChase === true,
    types: types,
    latestUpdatedAt: text(row.latestUpdatedAt) || null,
  };
}

export function consumeExceptionRow(value: unknown): CollectionsExceptionRow {
  const row = asRecord(value) || {};
  return {
    id: text(row.id),
    customerId: text(row.customerId || row.customer_id),
    customerName: text(row.customerName || row.customer_name) || text(row.customerId || row.customer_id),
    invoiceIds: invoiceIds(row.invoiceIds || row.invoice_ids),
    exceptionType: parseExceptionType(row.exceptionType || row.type, "invoice_dispute") || "invoice_dispute",
    status: parseExceptionStatus(row.status),
    reason: text(row.reason),
    notes: text(row.notes),
    amount: row.amount == null || row.amount === "" ? null : money(row.amount),
    excludeFromAging: row.excludeFromAging === true,
    excludeFromChase: row.excludeFromChase === true,
    updatedAt: text(row.updatedAt || row.updated_at),
  };
}

/** Parse GET /api/collections/exceptions/summary. */
export function parseExceptionSummaryPayload(payload: unknown): {
  customers: CollectionsExceptionSummary[];
  byCustomerId: Record<string, CollectionsExceptionSummary>;
  openExceptions: CollectionsExceptionRow[];
  counts: ExceptionSummaryCounts;
} {
  const wrapped = asRecord(payload) || {};
  const byCustomerId: Record<string, CollectionsExceptionSummary> = {};
  const map = asRecord(wrapped.byCustomerId);
  if (map) {
    const keys = Object.keys(map);
    for (let i = 0; i < keys.length; i++) {
      const parsed = parseExceptionSummaryRow({ customerId: keys[i], ...asRecord(map[keys[i]]) });
      if (!parsed) continue;
      byCustomerId[parsed.customerId] = parsed;
    }
  }
  const list = Array.isArray(wrapped.customers) ? wrapped.customers : [];
  for (let j = 0; j < list.length; j++) {
    const parsed = parseExceptionSummaryRow(list[j]);
    if (!parsed) continue;
    byCustomerId[parsed.customerId] = parsed;
  }
  const customers: CollectionsExceptionSummary[] = [];
  const ids = Object.keys(byCustomerId);
  for (let k = 0; k < ids.length; k++) customers.push(byCustomerId[ids[k]]);

  const openExceptions: CollectionsExceptionRow[] = [];
  const rawOpen = Array.isArray(wrapped.openExceptions) ? wrapped.openExceptions : [];
  for (let o = 0; o < rawOpen.length; o++) openExceptions.push(consumeExceptionRow(rawOpen[o]));

  const rawCounts = asRecord(wrapped.counts) || {};
  const counts: ExceptionSummaryCounts = {
    open: int(rawCounts.open),
    inReview: int(rawCounts.inReview),
    resolved: int(rawCounts.resolved),
    cancelled: int(rawCounts.cancelled),
    total: int(rawCounts.total),
  };

  return { customers: customers, byCustomerId: byCustomerId, openExceptions: openExceptions, counts: counts };
}

export type CollectorExceptionBook = {
  customers: CollectionsExceptionSummary[];
  byCustomerId: Record<string, CollectionsExceptionSummary>;
  openExceptions: CollectionsExceptionRow[];
  counts: ExceptionSummaryCounts;
};

export function emptyCollectorExceptionBook(): CollectorExceptionBook {
  return { customers: [], byCustomerId: {}, openExceptions: [], counts: emptyExceptionCounts() };
}
