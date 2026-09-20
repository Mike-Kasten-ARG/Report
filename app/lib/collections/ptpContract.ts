/**
 * Published PTP contract for other Collections lanes.
 *
 * This slice owns create/track of promise-to-pay only.
 * Coder 5 (collector ownership / queues / broken-promise activity) should
 * READ these fields and APIs. Do not dual-write collection_promises from
 * that lane. Coder 2 Task List reads followUpAt only.
 */

import type { CollectionNote, CollectionPromise } from "./types";

export const COLLECTIONS_PTP_API = "/api/collections/promises";
export const COLLECTIONS_PTP_SUMMARY_API = "/api/collections/promises/summary";
export const COLLECTIONS_PTP_CONTEXT_API = "/api/collections/context";

export const COLLECTIONS_PTP_STATUSES = ["open", "kept", "broken", "cancelled"] as const;
export type CollectionsPtpStatus = (typeof COLLECTIONS_PTP_STATUSES)[number];

/** Stable row Coder 5 can join without counting raw arrays. */
export type CollectionsPtpRow = Pick<
  CollectionPromise,
  | "id"
  | "customerId"
  | "customerName"
  | "invoiceIds"
  | "amount"
  | "promisedAt"
  | "followUpAt"
  | "paidAmount"
  | "remainingAmount"
  | "status"
  | "broken"
  | "updatedAt"
>;

export type CollectionsPtpHistoryRow = Pick<
  CollectionNote,
  "id" | "customerId" | "promiseId" | "noteType" | "body" | "createdAt" | "createdBy"
>;

export function toPtpRow(row: CollectionPromise): CollectionsPtpRow {
  return {
    id: row.id,
    customerId: row.customerId,
    customerName: row.customerName,
    invoiceIds: row.invoiceIds,
    amount: row.amount,
    promisedAt: row.promisedAt,
    followUpAt: row.followUpAt,
    paidAmount: row.paidAmount,
    remainingAmount: row.remainingAmount,
    status: row.status,
    broken: row.broken,
    updatedAt: row.updatedAt,
  };
}

export function brokenPtpRows(rows: CollectionPromise[]): CollectionsPtpRow[] {
  const list = Array.isArray(rows) ? rows : [];
  const out: CollectionsPtpRow[] = [];
  for (let i = 0; i < list.length; i++) {
    if (list[i].broken) out.push(toPtpRow(list[i]));
  }
  return out;
}
