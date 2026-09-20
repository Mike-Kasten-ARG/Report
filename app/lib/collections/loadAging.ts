import {
  COLLECTIONS_AGING_NOTE,
  buildAgingBucketDetail,
  buildAgingSummary,
  type CollectionsAgingBucketId,
  type CollectionsAgingFilters,
  type CollectionsAgingInvoice,
} from "./aging";
import { loadEligibleOpenArInvoices } from "./loadEligibleInvoices";

export type CollectionsAgingLoadResult = {
  asOf: string | null;
  invoices: CollectionsAgingInvoice[];
  source: "ar-open" | "empty";
  truncated: boolean;
  note: string;
  error?: string;
};

export type LoadOpenArAgingOpts = {
  companyTag: string;
  bucket?: CollectionsAgingBucketId | null;
  lite?: boolean;
  limit?: number;
};

function invoicesForBucket(invoices: CollectionsAgingInvoice[], bucket?: CollectionsAgingBucketId | null) {
  if (!bucket) return invoices;
  const out: CollectionsAgingInvoice[] = [];
  for (let i = 0; i < invoices.length; i++) {
    if (invoices[i].bucketId === bucket) out.push(invoices[i]);
  }
  return out;
}

/**
 * Aging invoice book. Same eligible population as Letters and Task List.
 * `lite` / `limit` do not cap the population or change totals.
 */
export async function loadOpenArAgingInvoices(opts: LoadOpenArAgingOpts): Promise<CollectionsAgingLoadResult> {
  const loaded = await loadEligibleOpenArInvoices({ companyTag: opts.companyTag });
  const invoices = invoicesForBucket(loaded.invoices, opts.bucket);
  return {
    asOf: loaded.asOf,
    invoices: invoices,
    source: loaded.invoices.length ? "ar-open" : "empty",
    truncated: false,
    note: loaded.note || COLLECTIONS_AGING_NOTE,
    error: loaded.error,
  };
}

export async function loadCollectionsAgingSummary(opts: {
  companyTag: string;
  filters?: CollectionsAgingFilters;
}) {
  const loaded = await loadEligibleOpenArInvoices({ companyTag: opts.companyTag });
  const summary = buildAgingSummary(loaded.invoices, opts.filters);
  return {
    asOf: loaded.asOf,
    source: loaded.invoices.length ? ("ar-open" as const) : ("empty" as const),
    truncated: false,
    error: loaded.error,
    ...summary,
  };
}

export async function loadCollectionsAgingBucket(opts: {
  companyTag: string;
  bucket: CollectionsAgingBucketId;
  filters?: CollectionsAgingFilters;
  lite?: boolean;
  limit?: number;
}) {
  const loaded = await loadEligibleOpenArInvoices({ companyTag: opts.companyTag });
  const detail = buildAgingBucketDetail(loaded.invoices, opts.bucket, opts.filters);
  return {
    asOf: loaded.asOf,
    source: loaded.invoices.length ? ("ar-open" as const) : ("empty" as const),
    truncated: false,
    lite: false,
    error: loaded.error,
    ...detail,
  };
}
