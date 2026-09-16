/**
 * Hook for Coder 5 (#123) broken-PTP counts on the Letters worklist.
 *
 * DO NOT invent a counter. Do not enumerate `promises[]` / `brokenPromises[]`
 * and take `.length`. Coder 5 will expose a stable numeric `brokenPtpCount`
 * read; until that path/shape is published, skip multiply (factor = 1) so:
 *
 *   score = dollars × agingBand × 1
 *
 * Accepted shapes ONLY (explicit numbers):
 *   { brokenPtpCount: { "<customerId>": 2 } }
 *   { counts: { "<customerId>": 2 } }
 *   { customers: [{ id | customerId, brokenPtpCount | brokenPromiseCount: 2 }] }
 *
 * When Coder 5 publishes the path, set `BROKEN_PTP_COUNT_PATH` (and keep
 * tenant-scoped fetch). Until then this module does not hit their APIs.
 *
 * Do not mount PromiseNotesPanel here. Aging homepage and letter PDF stay out.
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

function explicitCount(row: Record<string, unknown>): number | null {
  if (row.brokenPtpCount != null && row.brokenPtpCount !== "") return num(row.brokenPtpCount);
  if (row.brokenPromiseCount != null && row.brokenPromiseCount !== "") return num(row.brokenPromiseCount);
  return null;
}

/**
 * Set this when Coder 5 publishes the stable count read (path + query).
 * `null` = skip fetch; factor 1.
 */
export const BROKEN_PTP_COUNT_PATH: string | null = null;

/** Neutral multiplier until a published brokenPtpCount is on the payload. */
export const INTERIM_BROKEN_PTP = 1;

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

function readCountMap(value: unknown): Record<string, number> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const src = value as Record<string, unknown>;
  const keys = Object.keys(src);
  if (!keys.length) return null;
  const out: Record<string, number> = {};
  for (let i = 0; i < keys.length; i++) {
    const id = text(keys[i]);
    if (!id) continue;
    putCount(out, id, num(src[keys[i]]));
  }
  return Object.keys(out).length ? out : null;
}

/**
 * Parse a published Coder 5 count payload. Ignores promise row lists.
 * Returns `null` when no explicit numeric count field is present.
 */
export function parseBrokenPtpCountPayload(payload: unknown): Record<string, number> | null {
  const wrapped = asRecord(payload);
  if (!wrapped) return null;

  const fromBrokenPtpCount = readCountMap(wrapped.brokenPtpCount);
  if (fromBrokenPtpCount) return fromBrokenPtpCount;
  const fromCounts = readCountMap(wrapped.counts);
  if (fromCounts) return fromCounts;

  if (typeof wrapped.brokenPtpCount === "number" && text(wrapped.customerId || wrapped.customer_id)) {
    const one: Record<string, number> = {};
    putCount(one, text(wrapped.customerId || wrapped.customer_id), wrapped.brokenPtpCount);
    return one;
  }

  if (Array.isArray(wrapped.customers)) {
    const out: Record<string, number> = {};
    let found = false;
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
    return found ? out : null;
  }

  return null;
}

export async function fetchBrokenPtpLookup(
  fetcher: typeof fetch = fetch
): Promise<BrokenPtpLookup> {
  const path = BROKEN_PTP_COUNT_PATH;
  if (!path) {
    return emptyBrokenPtpLookup({ source: "interim", path: null });
  }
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
      error: e && e.message ? String(e.message) : "Broken PTP count request failed",
      status: 0,
      path: path,
    });
  }
}
