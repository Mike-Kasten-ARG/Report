/**
 * Collections manager strip — thin KPI contract (not a dashboard).
 *
 * Aging $ by bucket prefers Coder 1 / Big Dog:
 *   GET /api/collections/aging
 *   GET /api/collections/aging/buckets  (openAmount alias of balance)
 * Bucket ids match LETTER_BUCKET_IDS / Coder 1 half-open days-past-due.
 *
 * Other cells are honest empty when their store is missing:
 *   Open PTP $     → public.collection_promises (Coder 5)
 *   Print packs    → public.collection_letter_assignments history (pdf/print count; not email delivery)
 *   Overdue FUs    → public.collection_task_follow_ups + Task List followUpAt
 */

import { nyCalendarIso } from "../years";
import { collectionsLettersHref, LETTER_BUCKET_IDS, type LetterBucketId } from "./routes";
import { normalizeFollowUpAt } from "./followUp";
import type { CollectionTask } from "./tasks";

export const COLLECTIONS_MANAGER_STRIP_API = "/api/collections/manager-strip";

export const STRIP_AGING_BUCKET_IDS = LETTER_BUCKET_IDS;

export type StripAgingSource = "aging-api" | "aging-buckets-api" | "open-ar" | "empty";

export type StripAgingBucket = {
  id: LetterBucketId;
  label: string;
  balance: number;
  invoiceCount: number;
  customerCount: number;
  lettersPath: string;
};

export type StripAging = {
  available: boolean;
  source: StripAgingSource;
  asOf: string | null;
  buckets: StripAgingBucket[];
  totalBalance: number;
  note: string | null;
};

export type StripCountMetric = {
  available: boolean;
  count: number;
  amount: number;
  note: string | null;
};

export type CollectionsManagerStripPayload = {
  aging: StripAging;
  openPtp: StripCountMetric;
  lettersSent: StripCountMetric;
  overdueFollowUps: StripCountMetric;
  /** Invoices on customers whose open AR exceeds non-kept PTP. Drills to /collections/over-promise. */
  exceedingPromise: StripCountMetric;
};

function money(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function int(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
}

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

export function emptyAgingBuckets(): StripAgingBucket[] {
  const out: StripAgingBucket[] = [];
  for (let i = 0; i < STRIP_AGING_BUCKET_IDS.length; i++) {
    const id = STRIP_AGING_BUCKET_IDS[i];
    out.push({
      id: id,
      label: id,
      balance: 0,
      invoiceCount: 0,
      customerCount: 0,
      lettersPath: collectionsLettersHref(id),
    });
  }
  return out;
}

export function emptyStripAging(note?: string | null): StripAging {
  return {
    available: false,
    source: "empty",
    asOf: null,
    buckets: emptyAgingBuckets(),
    totalBalance: 0,
    note: note || "Aging API is not available yet.",
  };
}

export function emptyCountMetric(note?: string | null): StripCountMetric {
  return {
    available: false,
    count: 0,
    amount: 0,
    note: note || null,
  };
}

export function emptyManagerStrip(opts?: {
  agingNote?: string | null;
  ptpNote?: string | null;
  lettersNote?: string | null;
  followUpNote?: string | null;
  exceedingNote?: string | null;
}): CollectionsManagerStripPayload {
  return {
    aging: emptyStripAging(opts && opts.agingNote),
    openPtp: emptyCountMetric(opts && opts.ptpNote ? opts.ptpNote : "Promise-to-pay is not available yet."),
    lettersSent: emptyCountMetric(opts && opts.lettersNote ? opts.lettersNote : "Letter history is not available yet."),
    overdueFollowUps: emptyCountMetric(
      opts && opts.followUpNote ? opts.followUpNote : "Follow-up dates are not available yet."
    ),
    exceedingPromise: emptyCountMetric(
      opts && opts.exceedingNote ? opts.exceedingNote : "Exceeding-promise is not available yet."
    ),
  };
}

export function isLetterBucketId(value: string): value is LetterBucketId {
  return STRIP_AGING_BUCKET_IDS.indexOf(value as LetterBucketId) >= 0;
}

/** Map Coder 1 days-past-due (CURRENT_DATE - due_date) onto half-open buckets. */
export function stripBucketFromDaysPastDue(daysPastDueRaw: number | null | undefined, unknownDue?: boolean): LetterBucketId {
  if (unknownDue || daysPastDueRaw == null || !Number.isFinite(Number(daysPastDueRaw))) return "0-30";
  const days = Math.max(0, Math.floor(Number(daysPastDueRaw)));
  if (days < 30) return "0-30";
  if (days < 60) return "30-60";
  if (days < 90) return "60-90";
  if (days < 120) return "90-120";
  return "120+";
}

function bucketFromRow(raw: Record<string, unknown>): StripAgingBucket | null {
  const idRaw = text(raw.id || raw.bucketId || raw.bucket || raw.label);
  if (!isLetterBucketId(idRaw)) return null;
  const balance = raw.openAmount != null && raw.openAmount !== "" ? money(raw.openAmount) : money(raw.balance);
  return {
    id: idRaw,
    label: text(raw.label) || idRaw,
    balance: balance,
    invoiceCount: int(raw.invoiceCount ?? raw.invoice_count),
    customerCount: int(raw.customerCount ?? raw.customer_count),
    lettersPath: text(raw.lettersPath || raw.href) || collectionsLettersHref(idRaw),
  };
}

/**
 * Parse GET /api/collections/aging or GET /api/collections/aging/buckets.
 * Returns null when the payload is not an aging response (404 HTML, unrelated error, etc.).
 */
export function agingBucketsFromApiPayload(payload: unknown): StripAging | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  const rec = payload as Record<string, unknown>;
  const list = Array.isArray(rec.buckets) ? rec.buckets : null;
  if (!list) return null;

  const byId: Record<string, StripAgingBucket> = {};
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    if (!row || typeof row !== "object") continue;
    const bucket = bucketFromRow(row as Record<string, unknown>);
    if (bucket) byId[bucket.id] = bucket;
  }

  const buckets = emptyAgingBuckets().map(function (slot) {
    return byId[slot.id] || slot;
  });

  let totalBalance = 0;
  for (let i = 0; i < buckets.length; i++) totalBalance += buckets[i].balance;
  const totals = rec.totals && typeof rec.totals === "object" ? (rec.totals as Record<string, unknown>) : null;
  if (totals) {
    if (totals.openAmount != null) totalBalance = money(totals.openAmount);
    else if (totals.balance != null) totalBalance = money(totals.balance);
  }

  return {
    available: true,
    source: "aging-api",
    asOf: text(rec.asOf || rec.as_of).slice(0, 10) || null,
    buckets: buckets,
    totalBalance: totalBalance,
    note: text(rec.note) || null,
  };
}

export function markAgingSource(aging: StripAging, source: StripAgingSource): StripAging {
  return { ...aging, source: source, available: source !== "empty" };
}

export function agingFromSqlRows(
  rows: Array<{
    bucketId?: unknown;
    balance?: unknown;
    invoiceCount?: unknown;
    customerCount?: unknown;
  }>,
  asOf?: string | null
): StripAging {
  const byId: Record<string, StripAgingBucket> = {};
  for (let i = 0; i < rows.length; i++) {
    const bucket = bucketFromRow({
      id: rows[i].bucketId,
      balance: rows[i].balance,
      invoiceCount: rows[i].invoiceCount,
      customerCount: rows[i].customerCount,
    });
    if (bucket) byId[bucket.id] = bucket;
  }
  const buckets = emptyAgingBuckets().map(function (slot) {
    return byId[slot.id] || slot;
  });
  let totalBalance = 0;
  for (let i = 0; i < buckets.length; i++) totalBalance += buckets[i].balance;
  return {
    available: true,
    source: "open-ar",
    asOf: asOf ? String(asOf).slice(0, 10) : null,
    buckets: buckets,
    totalBalance: totalBalance,
    note: null,
  };
}

export function countMetric(opts: { count?: unknown; amount?: unknown; note?: string | null }): StripCountMetric {
  return {
    available: true,
    count: int(opts.count),
    amount: money(opts.amount),
    note: opts.note || null,
  };
}

/** Open PTP = status open and promised date (else followUpAt) on or after today. */
export function openPtpFromPromises(
  rows: Array<{
    status?: unknown;
    followUpAt?: unknown;
    promisedAt?: unknown;
    amount?: unknown;
    remainingAmount?: unknown;
  }>,
  today?: string
): StripCountMetric {
  const day = normalizeFollowUpAt(today) || nyCalendarIso();
  let amount = 0;
  let count = 0;
  for (let i = 0; i < rows.length; i++) {
    const status = text(rows[i].status).toLowerCase();
    if (status !== "open" && status !== "pending") continue;
    const due = normalizeFollowUpAt(rows[i].promisedAt) || normalizeFollowUpAt(rows[i].followUpAt);
    if (!due || due < day) continue;
    amount += money(rows[i].remainingAmount != null ? rows[i].remainingAmount : rows[i].amount);
    count += 1;
  }
  return countMetric({ count: count, amount: amount });
}

export function lettersSentFromHistory(opts: { total?: unknown; pdfCount?: unknown; hasAction?: boolean }): StripCountMetric {
  const total = int(opts.total);
  const pdfCount = int(opts.pdfCount);
  if (opts.hasAction) {
    return countMetric({
      count: pdfCount,
      amount: 0,
      note: pdfCount === 0 && total > 0 ? total + " assignment" + (total === 1 ? "" : "s") + ", no print packs yet" : null,
    });
  }
  return countMetric({ count: total, amount: 0 });
}

export function overdueFollowUpsFromTasks(tasks: CollectionTask[], today?: string): StripCountMetric {
  const day = normalizeFollowUpAt(today) || nyCalendarIso();
  let count = 0;
  let amount = 0;
  for (let i = 0; i < tasks.length; i++) {
    const followUpAt = normalizeFollowUpAt(tasks[i].followUpAt);
    if (!followUpAt || followUpAt >= day) continue;
    count += 1;
    amount += money(tasks[i].overdueBalance || tasks[i].balance);
  }
  return countMetric({ count: count, amount: amount });
}

export function mergeOverdueFollowUps(store: StripCountMetric, fromTasks: StripCountMetric): StripCountMetric {
  if (!store.available && !fromTasks.available) {
    return emptyCountMetric("Follow-up dates are not available yet.");
  }
  if (store.available) {
    return {
      available: true,
      count: store.count,
      amount: fromTasks.available && fromTasks.amount > 0 ? fromTasks.amount : store.amount,
      note: store.note,
    };
  }
  return fromTasks;
}

export function dbUnavailable(e: unknown): boolean {
  const msg = String((e && (e as { message?: string }).message) || e || "").toLowerCase();
  return (
    msg.indexOf("does not exist") >= 0 ||
    msg.indexOf("undefined table") >= 0 ||
    msg.indexOf("permission denied") >= 0 ||
    msg.indexOf("TODO(backend)") >= 0 ||
    msg.indexOf("column") >= 0 && msg.indexOf("does not exist") >= 0
  );
}
