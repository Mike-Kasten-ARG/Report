/**
 * Thin homepage card projection of the shared aging summary.
 * Does not run SQL — maps loadCollectionsAgingSummary buckets onto Coder 4's card fields.
 * Bucket clicks are a plain Link to lettersPath; do not prefetch or await Letters loaders.
 */

import {
  agingLettersPath,
  parseAgingBucketParam,
  type CollectionsAgingBucketId,
  type CollectionsAgingBucketSummary,
  type CollectionsAgingTotals,
} from "./aging";
import { collectionsLettersHref } from "./routes";

/** Next.js Link prefetch of /collections/letters would stall the click on the force-dynamic layout. */
export const HOMEPAGE_AGING_LINK_PREFETCH = false;

export function homepageAgingCardHref(card: {
  id?: string | null;
  lettersPath?: string | null;
  href?: string | null;
}): string {
  const fromApi = String(card.lettersPath || card.href || "").trim();
  if (fromApi) return fromApi;
  const id = parseAgingBucketParam(card.id);
  if (id) return agingLettersPath(id);
  return collectionsLettersHref(card.id);
}

export type HomepageAgingBucket = {
  id: CollectionsAgingBucketId;
  label: string;
  customerCount: number;
  openAmount: number;
  currency: "USD";
  lettersPath: string;
};

export type HomepageAgingBucketsResponse = {
  buckets: HomepageAgingBucket[];
  totals: { customerCount: number; openAmount: number };
};

function money(n: unknown) {
  const value = Number(n);
  return Number.isFinite(value) ? value : 0;
}

function intCount(n: unknown) {
  const value = Number(n);
  return Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
}

export function toHomepageAgingBuckets(summary: {
  buckets?: Array<Partial<CollectionsAgingBucketSummary> & { openAmount?: number; href?: string }>;
  totals?: Partial<CollectionsAgingTotals> & { openAmount?: number; customerCount?: number };
}): HomepageAgingBucketsResponse {
  const buckets: HomepageAgingBucket[] = [];
  const list = Array.isArray(summary.buckets) ? summary.buckets : [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    const id = row.id as CollectionsAgingBucketId;
    if (!id) continue;
    buckets.push({
      id: id,
      label: String(row.label || id),
      customerCount: intCount(row.customerCount),
      openAmount: money(row.openAmount != null ? row.openAmount : row.balance),
      currency: "USD",
      lettersPath: String(row.lettersPath || row.href || agingLettersPath(id)),
    });
  }
  const totals = summary.totals || {};
  return {
    buckets: buckets,
    totals: {
      customerCount: intCount(totals.customerCount),
      openAmount: money(totals.openAmount != null ? totals.openAmount : totals.balance),
    },
  };
}
