/**
 * Broken promise-to-pay counts for Letters worklist priority.
 *
 * Consume Coder 5 (PR #123) — do not mount PromiseNotesPanel here and do not
 * invent PTP history. Tenant scope is the same session tenant as letterAuth.
 *
 * Live hook (preferred, batch — no per-customer N+1):
 *   GET /api/collections/promises?broken=1
 *   → { promises: [{ customerId, broken?: true }] }
 *
 * Per-customer (documented, not used for the worklist):
 *   GET /api/collections/context?customerId=
 *   → { brokenPromises: [...] }
 *
 * Optional bulk (if Coder 5 adds it later; parsed when present):
 *   GET /api/collections/context/customers?bucket=
 *   → { customers: [{ id, brokenPromiseCount | brokenPromises }] }
 *
 * Interim when those APIs 404 / are missing: defaultCount = 1 so
 *   score = dollars × agingBand × 1
 * That is a neutral multiplier, not fake promise rows.
 */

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

function truthyBroken(row: Record<string, unknown>): boolean {
  const status = text(row.status || row.promiseStatus).toLowerCase();
  if (row.broken === true || row.broken === 1 || row.broken === "1") return true;
  if (status === "broken") return true;
  return false;
}

export const BROKEN_PTP_PROMISES_PATH = "/api/collections/promises?broken=1";

/** Neutral multiplier while Coder 5 PTP APIs are not live. */
export const INTERIM_BROKEN_PTP = 1;

export type BrokenPtpSource = "promises" | "interim";

export type BrokenPtpLookup = {
  source: BrokenPtpSource;
  defaultCount: number;
  byCustomer: Record<string, number>;
  error: string | null;
  status: number;
};

export function emptyBrokenPtpLookup(overrides?: Partial<BrokenPtpLookup>): BrokenPtpLookup {
  return {
    source: "interim",
    defaultCount: INTERIM_BROKEN_PTP,
    byCustomer: {},
    error: null,
    status: 0,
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

function addCount(byCustomer: Record<string, number>, customerId: string, n: number) {
  const id = text(customerId);
  if (!id) return;
  const next = Math.max(0, num(n));
  byCustomer[id] = (byCustomer[id] || 0) + next;
}

function customerIdFromRow(row: Record<string, unknown>): string {
  return text(row.customerId || row.customer_id || row.custNum || row.cust_num || row.customer || row.id);
}

/** Parse Coder 5 `{ promises }` / `{ brokenPromises }` / `{ counts }` / `{ customers }`. */
export function parseBrokenPtpPayload(payload: unknown, brokenQueryAlreadyApplied = false): Record<string, number> {
  const byCustomer: Record<string, number> = {};
  const wrapped = asRecord(payload);

  if (wrapped && wrapped.counts && typeof wrapped.counts === "object" && !Array.isArray(wrapped.counts)) {
    const counts = wrapped.counts as Record<string, unknown>;
    Object.keys(counts).forEach(function (id) {
      addCount(byCustomer, id, num(counts[id]));
    });
    if (Object.keys(byCustomer).length) return byCustomer;
  }

  let rows: unknown[] = [];
  if (wrapped && Array.isArray(wrapped.promises)) rows = wrapped.promises;
  else if (wrapped && Array.isArray(wrapped.brokenPromises)) rows = wrapped.brokenPromises;
  else if (Array.isArray(payload)) rows = payload;
  else if (wrapped && Array.isArray(wrapped.customers)) {
    for (let i = 0; i < wrapped.customers.length; i++) {
      const row = asRecord(wrapped.customers[i]);
      if (!row) continue;
      const id = customerIdFromRow(row);
      if (Array.isArray(row.brokenPromises)) {
        addCount(byCustomer, id, row.brokenPromises.length);
      } else if (row.brokenPromiseCount != null || row.brokenPtp != null || row.brokenPtpCount != null) {
        addCount(byCustomer, id, num(row.brokenPromiseCount || row.brokenPtp || row.brokenPtpCount));
      }
    }
    return byCustomer;
  }

  for (let i = 0; i < rows.length; i++) {
    const row = asRecord(rows[i]);
    if (!row) continue;
    if (!brokenQueryAlreadyApplied && !truthyBroken(row) && !Array.isArray(wrapped && wrapped.brokenPromises)) {
      continue;
    }
    addCount(byCustomer, customerIdFromRow(row), 1);
  }
  return byCustomer;
}

export async function fetchBrokenPtpLookup(
  fetcher: typeof fetch = fetch
): Promise<BrokenPtpLookup> {
  try {
    const res = await fetcher(BROKEN_PTP_PROMISES_PATH, { cache: "no-store" });
    if (res.status === 401) {
      return emptyBrokenPtpLookup({
        source: "interim",
        error: "Unauthorized",
        status: 401,
      });
    }
    if (res.status === 404 || res.status === 501) {
      return emptyBrokenPtpLookup({
        source: "interim",
        error: null,
        status: res.status,
      });
    }
    const payload = await res.json().catch(function () {
      return null;
    });
    if (!res.ok) {
      const row = asRecord(payload);
      return emptyBrokenPtpLookup({
        source: "interim",
        error: text(row && row.error) || "Broken PTP unavailable (" + res.status + ")",
        status: res.status,
      });
    }
    return {
      source: "promises",
      defaultCount: 0,
      byCustomer: parseBrokenPtpPayload(payload, true),
      error: null,
      status: res.status,
    };
  } catch (e: any) {
    return emptyBrokenPtpLookup({
      source: "interim",
      error: e && e.message ? String(e.message) : "Broken PTP request failed",
      status: 0,
    });
  }
}
