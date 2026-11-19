/**
 * Coder 5 (#123) broken-PTP counts for Letters worklist priority.
 *
 * Live read (do not invent a second store or count promise rows):
 *   GET /api/collections/promises/summary
 *   Optional: ?customerId= / ?customerIds=
 *   { customers[], byCustomerId: { [id]: { brokenPromiseCount, openPromiseCount, pauseChase } } }
 *
 * Join: byCustomerId[customer.id]?.brokenPromiseCount || 0
 *
 * Related (not used for the worklist batch):
 *   GET /api/collections/context?customerId=
 *   GET /api/collections/promises?customerId=
 *
 * A 200 with `{ customers: [], byCustomerId: {} }` is live zeros (no rows yet).
 * Both published keys are required (`customers` array AND `byCustomerId` object).
 * Entries without a parsable numeric brokenPromiseCount stay interim — do not
 * fail open as live-with-zero. Interim / not-live is a real failure (4xx/5xx,
 * throw), a missing endpoint (404/501), or a malformed 200.
 * Never .length of promises[].
 * Do not mount PromiseNotesPanel. Aging homepage and letter PDF stay out.
 */

import { PUBLIC_UI_ERROR_MESSAGE } from "../http/publicErrorMessage";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

function num(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function explicitCount(row: Record<string, unknown>): number | null {
  if (row.brokenPromiseCount != null && row.brokenPromiseCount !== "") return num(row.brokenPromiseCount);
  if (row.brokenPtpCount != null && row.brokenPtpCount !== "") return num(row.brokenPtpCount);
  return null;
}

export const BROKEN_PTP_COUNT_PATH = "/api/collections/promises/summary";

/** Published count when missing from the map. Formula uses (1 + count). */
export const INTERIM_BROKEN_PTP = 0;

export type BrokenPtpSource = "coder5" | "interim";

export type BrokenPtpLookup = {
  source: BrokenPtpSource;
  defaultCount: number;
  byCustomer: Record<string, number>;
  error: string | null;
  status: number;
  path: string | null;
};

export function emptyBrokenPtpLookup(overrides?: Partial<BrokenPtpLookup>): BrokenPtpLookup {
  return {
    source: "interim",
    defaultCount: INTERIM_BROKEN_PTP,
    byCustomer: {},
    error: null,
    status: 0,
    path: BROKEN_PTP_COUNT_PATH,
    ...overrides,
  };
}

export function brokenPtpForCustomer(lookup: BrokenPtpLookup, customerId: string): number {
  const id = text(customerId);
  if (id && Object.prototype.hasOwnProperty.call(lookup.byCustomer, id)) {
    return Math.max(0, num(lookup.byCustomer[id]));
  }
  return Math.max(0, num(lookup.defaultCount));
}

function putCount(byCustomer: Record<string, number>, customerId: string, n: number) {
  const id = text(customerId);
  if (!id) return;
  byCustomer[id] = Math.max(0, num(n));
}

function countFromSummaryValue(value: unknown): number | null {
  if (typeof value === "number") return num(value);
  const row = asRecord(value);
  if (!row) return null;
  return explicitCount(row);
}

function isPublishedSummaryEnvelope(wrapped: Record<string, unknown>): boolean {
  return Array.isArray(wrapped.customers) && asRecord(wrapped.byCustomerId) != null;
}

function isEmptyPublishedSummary(wrapped: Record<string, unknown>): boolean {
  if (!isPublishedSummaryEnvelope(wrapped)) return false;
  const map = asRecord(wrapped.byCustomerId);
  return Array.isArray(wrapped.customers) && wrapped.customers.length === 0 && !!map && Object.keys(map).length === 0;
}

/**
 * Parse Coder 5 summary `{ byCustomerId, customers }` (explicit numbers only).
 * Ignores promise row lists. Empty `{ customers: [], byCustomerId: {} }` is a
 * live zero map. Half-envelopes and entries without a parsable
 * brokenPromiseCount return `null` (interim).
 */
export function parseBrokenPtpCountPayload(payload: unknown): Record<string, number> | null {
  const wrapped = asRecord(payload);
  if (!wrapped) return null;
  const out: Record<string, number> = {};
  let found = false;

  const map = asRecord(wrapped.byCustomerId || wrapped.brokenPtpCount || wrapped.counts);
  if (map) {
    const keys = Object.keys(map);
    for (let i = 0; i < keys.length; i++) {
      const count = countFromSummaryValue(map[keys[i]]);
      if (count == null) continue;
      putCount(out, keys[i], count);
      found = true;
    }
  }

  if (Array.isArray(wrapped.customers)) {
    for (let i = 0; i < wrapped.customers.length; i++) {
      const row = asRecord(wrapped.customers[i]);
      if (!row) continue;
      const count = explicitCount(row);
      if (count == null) continue;
      const id = text(row.customerId || row.customer_id || row.custNum || row.cust_num || row.id);
      if (!id) continue;
      putCount(out, id, count);
      found = true;
    }
  }

  if (typeof wrapped.brokenPromiseCount === "number" && text(wrapped.customerId || wrapped.customer_id)) {
    putCount(out, text(wrapped.customerId || wrapped.customer_id), wrapped.brokenPromiseCount);
    found = true;
  }

  if (!isPublishedSummaryEnvelope(wrapped)) return null;
  if (found) return out;
  if (isEmptyPublishedSummary(wrapped)) return out;
  return null;
}

export async function fetchBrokenPtpLookup(
  fetcher: typeof fetch = fetch
): Promise<BrokenPtpLookup> {
  const path = BROKEN_PTP_COUNT_PATH;
  try {
    const res = await fetcher(path, { cache: "no-store" });
    if (res.status === 401) {
      return emptyBrokenPtpLookup({
        source: "interim",
        error: "Unauthorized",
        status: 401,
        path: path,
      });
    }
    if (res.status === 404 || res.status === 501) {
      return emptyBrokenPtpLookup({
        source: "interim",
        error: null,
        status: res.status,
        path: path,
      });
    }
    const payload = await res.json().catch(function () {
      return null;
    });
    if (!res.ok) {
      const row = asRecord(payload);
      return emptyBrokenPtpLookup({
        source: "interim",
        error: text(row && row.error) || "Broken PTP count unavailable (" + res.status + ")",
        status: res.status,
        path: path,
      });
    }
    const counts = parseBrokenPtpCountPayload(payload);
    if (!counts) {
      return emptyBrokenPtpLookup({
        source: "interim",
        error: null,
        status: res.status,
        path: path,
      });
    }
    return {
      source: "coder5",
      defaultCount: INTERIM_BROKEN_PTP,
      byCustomer: counts,
      error: null,
      status: res.status,
      path: path,
    };
  } catch (e: any) {
    return emptyBrokenPtpLookup({
      source: "interim",
      error: PUBLIC_UI_ERROR_MESSAGE,
      status: 0,
      path: path,
    });
  }
}
