/**
 * Rules-based Collections worklist priority.
 *
 * Formula (Letters worklist, customer rows):
 *   score = dollars × agingBand × (1 + brokenPromiseCount)
 *
 *   dollars              = customer open AR balance (tenant-scoped)
 *   agingBand            = worst (oldest) invoice bucket multiplier
 *   brokenPromiseCount   = Coder 5 GET /api/collections/promises/summary
 *                          byCustomerId[customer.id]?.brokenPromiseCount || 0
 *
 * (1 + count) keeps $ × aging ranking when count is 0; each broken PTP boosts.
 * Do not invent a counter from promise row lists.
 *
 * Aging band multipliers:
 *   current / 1-30 → 1 · 30-60 → 2 · 60-90 → 3 · 90-120 → 4 · 120+ → 5 · unknown → 1
 *
 * Applied on /collections/letters only. Task List keeps Coder 4 high/medium/normal.
 * Aging homepage (Coder 1) and letter PDF/assign APIs (Coder 3) are untouched.
 */

import { parseCollectionsBucket, type CollectionsBucket } from "./buckets";
import type { LetterCustomer, LetterInvoice } from "./invoiceShape";
import {
  INTERIM_BROKEN_PTP,
  brokenPtpForCustomer,
  type BrokenPtpLookup,
} from "./brokenPtp";

export const WORKLIST_PRIORITY_FORMULA = "dollars × agingBand × (1 + brokenPromiseCount)";

/** Letters aging-bucket multipliers. Higher = older / hotter. */
export const AGING_BAND_MULTIPLIER: Record<CollectionsBucket, number> = {
  current: 1,
  "1-30": 1,
  "30-60": 2,
  "60-90": 3,
  "90-120": 4,
  "120+": 5,
};

export type WorklistPriorityInput = {
  dollars: number;
  agingBand: number;
  brokenPtp: number;
};

export type RankedLetterCustomer = LetterCustomer & {
  priorityScore: number;
  agingBand: number;
  agingBucket: CollectionsBucket | null;
  brokenPtp: number;
  brokenPtpSource: BrokenPtpLookup["source"];
};

function money(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function daysBand(daysPastDue: number | null | undefined): number {
  if (daysPastDue == null || !Number.isFinite(Number(daysPastDue))) return 1;
  const days = Number(daysPastDue);
  if (days <= 30) return 1;
  if (days <= 60) return 2;
  if (days <= 90) return 3;
  if (days <= 120) return 4;
  return 5;
}

/** Multiplier for a Letters or Task List aging label. Unknown → 1. */
export function agingBandMultiplier(bucket: string | null | undefined): number {
  const parsed = parseCollectionsBucket(bucket);
  if (parsed) return AGING_BAND_MULTIPLIER[parsed];
  return 1;
}

export function agingBandFromInvoice(invoice: Pick<LetterInvoice, "bucket" | "daysPastDue">): number {
  const fromBucket = agingBandMultiplier(invoice.bucket);
  if (invoice.bucket && parseCollectionsBucket(invoice.bucket)) return fromBucket;
  if (invoice.daysPastDue != null) return daysBand(invoice.daysPastDue);
  return fromBucket;
}

/** Worst (highest) band among a customer's invoices. Empty list → 1. */
export function worstAgingBand(
  invoices: Array<Pick<LetterInvoice, "bucket" | "daysPastDue">> | null | undefined
): number {
  const list = Array.isArray(invoices) ? invoices : [];
  let worst = 1;
  for (let i = 0; i < list.length; i++) {
    const band = agingBandFromInvoice(list[i]);
    if (band > worst) worst = band;
  }
  return worst;
}

export function worstAgingBucket(
  invoices: Array<Pick<LetterInvoice, "bucket" | "daysPastDue">> | null | undefined
): CollectionsBucket | null {
  const list = Array.isArray(invoices) ? invoices : [];
  let worst: CollectionsBucket | null = null;
  let worstBand = 0;
  for (let i = 0; i < list.length; i++) {
    const parsed = parseCollectionsBucket(list[i].bucket);
    const band = parsed ? AGING_BAND_MULTIPLIER[parsed] : agingBandFromInvoice(list[i]);
    if (band > worstBand) {
      worstBand = band;
      worst = parsed;
    }
  }
  return worst;
}

/**
 * score = dollars × agingBand × (1 + brokenPromiseCount)
 * Negative dollars clamp to 0. Aging band clamps to ≥ 1. Count clamps to ≥ 0.
 */
export function worklistScore(opts: WorklistPriorityInput): number {
  const dollars = Math.max(0, money(opts.dollars));
  const agingBand = Math.max(1, money(opts.agingBand) || 1);
  const brokenPtp = Math.max(0, money(opts.brokenPtp));
  return dollars * agingBand * (1 + brokenPtp);
}

export function compareWorklistPriority(
  a: { priorityScore: number; dollars: number; agingBand: number; name?: string },
  b: { priorityScore: number; dollars: number; agingBand: number; name?: string }
): number {
  if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore;
  const aTie = Math.max(0, money(a.dollars)) * Math.max(1, money(a.agingBand) || 1);
  const bTie = Math.max(0, money(b.dollars)) * Math.max(1, money(b.agingBand) || 1);
  if (bTie !== aTie) return bTie - aTie;
  return String(a.name || "").localeCompare(String(b.name || ""));
}

export function rankLetterCustomers(
  customers: LetterCustomer[],
  lookup: BrokenPtpLookup
): RankedLetterCustomer[] {
  const list = Array.isArray(customers) ? customers : [];
  const ranked: RankedLetterCustomer[] = [];
  for (let i = 0; i < list.length; i++) {
    const customer = list[i];
    const agingBand = worstAgingBand(customer.invoices);
    const agingBucket = worstAgingBucket(customer.invoices);
    const brokenPtp = brokenPtpForCustomer(lookup, customer.id);
    ranked.push(
      Object.assign({}, customer, {
        agingBand: agingBand,
        agingBucket: agingBucket,
        brokenPtp: brokenPtp,
        brokenPtpSource: lookup.source,
        priorityScore: worklistScore({
          dollars: customer.balance,
          agingBand: agingBand,
          brokenPtp: brokenPtp,
        }),
      })
    );
  }
  ranked.sort(function (a, b) {
    return compareWorklistPriority(
      { priorityScore: a.priorityScore, dollars: a.balance, agingBand: a.agingBand, name: a.name },
      { priorityScore: b.priorityScore, dollars: b.balance, agingBand: b.agingBand, name: b.name }
    );
  });
  return ranked;
}

export function formatPriorityScore(score: number): string {
  const n = Math.max(0, money(score));
  if (n >= 1000000) return (n / 1000000).toFixed(1) + "M";
  if (n >= 1000) return (n / 1000).toFixed(1) + "K";
  return n.toLocaleString("en-US", { maximumFractionDigits: 0 });
}

export function priorityFormulaLabel(row: {
  dollars: number;
  agingBand: number;
  brokenPtp: number;
  brokenPtpSource?: BrokenPtpLookup["source"];
}): string {
  const dollars = Math.max(0, money(row.dollars));
  const agingBand = Math.max(1, money(row.agingBand) || 1);
  const brokenPtp = Math.max(0, money(row.brokenPtp));
  const interim = row.brokenPtpSource !== "coder5" ? " (summary not live; count 0)" : "";
  return (
    "$" +
    dollars.toLocaleString("en-US", { maximumFractionDigits: 0 }) +
    " × band " +
    agingBand +
    " × (1 + " +
    brokenPtp +
    " broken PTP)" +
    interim
  );
}

export { INTERIM_BROKEN_PTP };
