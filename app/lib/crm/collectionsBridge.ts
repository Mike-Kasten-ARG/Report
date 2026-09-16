/**
 * CRM Account → Collections bridge (B4). Mounted on Account detail only.
 *
 * Collections pages stay owned by Collections coders. This module builds
 * deep-links and reads Coder 5 PTP counts:
 *   GET /api/collections/promises/summary?customerId=
 *   → byCustomerId[id].openPromiseCount / brokenPromiseCount
 *
 * Customer identity is cust_num / inform_customer_id — the same `customer`
 * query Collections Letters and Customer 360 already use. Never nteCustomerId.
 */

import { BROKEN_PTP_COUNT_PATH } from "../collections/brokenPtp";
import {
  COLLECTIONS_HOME_HREF,
  COLLECTIONS_TASK_LIST_HREF,
  collectionsLettersWorkHref,
  isLetterBucketId,
} from "../collections/routes";
import { customer360Id } from "../mikes360/customerHref";

export const CRM_COLLECTIONS_AGING_HREF = COLLECTIONS_HOME_HREF;
export const CRM_COLLECTIONS_TASK_LIST_HREF = COLLECTIONS_TASK_LIST_HREF;
export const CRM_COLLECTIONS_PROMISE_SUMMARY_PATH = BROKEN_PTP_COUNT_PATH;

export type CrmCollectionsCustomerInput = {
  informCustomerId?: string | null;
  accountNumber?: string | null;
};

export type CrmCollectionsPtpCounts = {
  customerId: string;
  openPromiseCount: number;
  brokenPromiseCount: number;
  pauseChase: boolean;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

function count(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
}

/** Collections cust_num: inform_customer_id first, then account_number. Not nteCustomerId. */
export function crmCollectionsCustomerId(account?: CrmCollectionsCustomerInput | string | null): string {
  if (account == null) return "";
  if (typeof account === "string") return customer360Id({ customerId: account });
  const fromInform = customer360Id({ customerId: account.informCustomerId });
  if (fromInform) return fromInform;
  return customer360Id({ customerId: account.accountNumber });
}

export function crmCollectionsAgingHref(): string {
  return CRM_COLLECTIONS_AGING_HREF;
}

export function crmCollectionsTaskListHref(): string {
  return CRM_COLLECTIONS_TASK_LIST_HREF;
}

/** `/collections/letters?customer=<cust>&bucket=…` when those are known. */
export function crmCollectionsLettersHref(opts?: {
  customerId?: string | null;
  bucket?: string | null;
}): string {
  const customerId = crmCollectionsCustomerId(opts && opts.customerId);
  const bucketRaw = text(opts && opts.bucket);
  return collectionsLettersWorkHref({
    customerId: customerId,
    bucket: isLetterBucketId(bucketRaw) ? bucketRaw : "",
  });
}

export function crmCollectionsPromiseSummaryHref(customerId?: string | null): string {
  const id = crmCollectionsCustomerId(customerId);
  if (!id) return CRM_COLLECTIONS_PROMISE_SUMMARY_PATH;
  return CRM_COLLECTIONS_PROMISE_SUMMARY_PATH + "?customerId=" + encodeURIComponent(id);
}

function rowCustomerId(row: Record<string, unknown>): string {
  return text(row.customerId || row.customer_id || row.custNum || row.cust_num || row.customer || row.id);
}

function countsFromRow(row: Record<string, unknown>, fallbackId: string): CrmCollectionsPtpCounts | null {
  const hasOpen = row.openPromiseCount != null && row.openPromiseCount !== "";
  const hasBroken = row.brokenPromiseCount != null && row.brokenPromiseCount !== "";
  if (!hasOpen && !hasBroken) return null;
  const customerId = crmCollectionsCustomerId(rowCustomerId(row) || fallbackId);
  if (!customerId) return null;
  const openPromiseCount = hasOpen ? count(row.openPromiseCount) : 0;
  const brokenPromiseCount = hasBroken ? count(row.brokenPromiseCount) : 0;
  return {
    customerId: customerId,
    openPromiseCount: openPromiseCount,
    brokenPromiseCount: brokenPromiseCount,
    pauseChase: row.pauseChase === true || openPromiseCount > 0,
  };
}

/**
 * Parse GET /api/collections/promises/summary payload for one customer.
 * Returns null when the payload has no explicit count fields (do not invent).
 */
export function parseCrmCollectionsPtpCounts(
  payload: unknown,
  customerId?: string | null
): CrmCollectionsPtpCounts | null {
  const id = crmCollectionsCustomerId(customerId);
  const wrapped = asRecord(payload);
  if (!wrapped) return null;

  const map = asRecord(wrapped.byCustomerId || wrapped.byCustomer);
  if (id && map) {
    const direct = asRecord(map[id]);
    if (direct) {
      const fromMap = countsFromRow(direct, id);
      if (fromMap) return fromMap;
    }
    const keys = Object.keys(map);
    for (let i = 0; i < keys.length; i++) {
      if (crmCollectionsCustomerId(keys[i]) !== id) continue;
      const row = asRecord(map[keys[i]]);
      if (!row) continue;
      const fromKey = countsFromRow(row, id);
      if (fromKey) return fromKey;
    }
  }

  if (Array.isArray(wrapped.customers)) {
    for (let i = 0; i < wrapped.customers.length; i++) {
      const row = asRecord(wrapped.customers[i]);
      if (!row) continue;
      const parsed = countsFromRow(row, id);
      if (!parsed) continue;
      if (!id || parsed.customerId === id) return parsed;
    }
  }

  if (id) return countsFromRow(wrapped, id);
  return null;
}
