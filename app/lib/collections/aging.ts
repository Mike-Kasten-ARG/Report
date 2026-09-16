/**
 * Collections 1.0 aging dashboard contract.
 *
 * Days past due vs due_date on open AR (not invoice-age). Boundaries:
 *   0-30   → 0..30  (includes current / not-yet-due as 0)
 *   30-60  → 31..60
 *   60-90  → 61..90
 *   90-120 → 91..120
 *   120+   → 121+
 *
 * Query param for Letters (Coder 2) and drill: bucket=0-30|30-60|60-90|90-120|120+
 * Distinct from the Task List `aging=` filter (Current|1-30|31-60|61-90|91-150|150+).
 */

export const COLLECTIONS_AGING_BUCKETS = ["0-30", "30-60", "60-90", "90-120", "120+"] as const;

export type CollectionsAgingBucketId = (typeof COLLECTIONS_AGING_BUCKETS)[number];

export const COLLECTIONS_AGING_BUCKET_PARAM = "bucket";

export const COLLECTIONS_AGING_SOURCE_TABLES = ["nte_accounting_open_ar", "nte_invoice_h"] as const;

export const COLLECTIONS_LETTERS_HREF = "/collections/letters";

export const COLLECTIONS_AGING_HREF = "/collections/aging";

export const COLLECTIONS_AGING_NOTE =
  "Aging is open AR by days past due. Customer count is distinct accounts with open $ in that bucket (an account can appear in more than one card). $ open is invoice balances in the bucket only.";

const BUCKET_SET: Record<string, CollectionsAgingBucketId> = {
  "0-30": "0-30",
  "30-60": "30-60",
  "60-90": "60-90",
  "90-120": "90-120",
  "120+": "120+",
  "120plus": "120+",
  "120-plus": "120+",
};

export function isCollectionsAgingBucket(value: string): value is CollectionsAgingBucketId {
  for (let i = 0; i < COLLECTIONS_AGING_BUCKETS.length; i++) {
    if (COLLECTIONS_AGING_BUCKETS[i] === value) return true;
  }
  return false;
}

/** Map days past due (CURRENT_DATE - due_date, floored at 0) to a dashboard bucket. */
export function bucketForDaysPastDue(days: number | null | undefined): CollectionsAgingBucketId | "unknown" {
  if (days == null || !Number.isFinite(Number(days))) return "unknown";
  const d = Math.max(0, Math.floor(Number(days)));
  if (d <= 30) return "0-30";
  if (d <= 60) return "30-60";
  if (d <= 90) return "60-90";
  if (d <= 120) return "90-120";
  return "120+";
}

export function parseAgingBucket(raw: string | null | undefined): CollectionsAgingBucketId | null {
  const value = String(raw || "")
    .trim()
    .replace(/\s+/g, "");
  if (!value || value === "all") return null;
  const decoded = decodeBucketToken(value);
  return BUCKET_SET[decoded] || null;
}

function decodeBucketToken(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function agingBucketHref(basePath: string, bucket: CollectionsAgingBucketId) {
  return basePath + "?" + COLLECTIONS_AGING_BUCKET_PARAM + "=" + encodeURIComponent(bucket);
}

export function lettersHrefForBucket(bucket: CollectionsAgingBucketId) {
  return agingBucketHref(COLLECTIONS_LETTERS_HREF, bucket);
}

/** Coder 4 homepage card contract — one object per bucket, no extra SQL. */
export type HomepageAgingBucket = {
  id: CollectionsAgingBucketId;
  label: string;
  customerCount: number;
  openAmount: number;
  currency: "USD";
};

export type HomepageAgingBucketsResponse = {
  buckets: HomepageAgingBucket[];
};

export function toHomepageAgingBuckets(summary: AgingSummaryResponse): HomepageAgingBucketsResponse {
  const buckets: HomepageAgingBucket[] = [];
  const list = Array.isArray(summary.buckets) ? summary.buckets : [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    buckets.push({
      id: row.id,
      label: row.label || row.id,
      customerCount: intCount(row.customerCount),
      openAmount: money(row.openAmount),
      currency: "USD",
    });
  }
  return { buckets: buckets };
}

export function agingDrillHrefForBucket(bucket: CollectionsAgingBucketId) {
  return agingBucketHref(COLLECTIONS_AGING_HREF, bucket);
}

export type AgingBucketCard = {
  id: CollectionsAgingBucketId;
  label: string;
  customerCount: number;
  openAmount: number;
  invoiceCount: number;
  currency: "USD";
  href: string;
  drillHref: string;
};

export type AgingTotals = {
  customerCount: number;
  openAmount: number;
  invoiceCount: number;
};

export type AgingSummaryResponse = {
  asOf: string;
  source: { tables: string[] };
  buckets: AgingBucketCard[];
  totals: AgingTotals;
  unknownDueDate: AgingTotals;
  note: string;
  bucketParam: typeof COLLECTIONS_AGING_BUCKET_PARAM;
  bucketValues: CollectionsAgingBucketId[];
};

export type AgingInvoiceRow = {
  invoiceNum: string;
  invoiceDate: string | null;
  dueDate: string | null;
  balance: number;
  daysPastDue: number;
  bucket: CollectionsAgingBucketId | "unknown";
  terms: string;
  branch: string;
};

export type AgingCustomerRow = {
  custNum: string;
  customer: string;
  salesman: string;
  branch: string;
  openAmount: number;
  totalOpenAmount: number;
  invoiceCount: number;
  maxDaysPastDue: number;
  oldestBucket: CollectionsAgingBucketId | "unknown";
  invoices?: AgingInvoiceRow[];
};

export type AgingCustomersResponse = {
  asOf: string;
  bucket: CollectionsAgingBucketId | null;
  source: { tables: string[] };
  customerCount: number;
  openAmount: number;
  customers: AgingCustomerRow[];
  limit: number;
  offset: number;
  note: string;
  bucketParam: typeof COLLECTIONS_AGING_BUCKET_PARAM;
  bucketValues: CollectionsAgingBucketId[];
};

export type AgingQuery = {
  bucket: CollectionsAgingBucketId | null;
  q: string | null;
  custNum: string | null;
  includeInvoices: boolean;
  limit: number;
  offset: number;
};

export type AgingQueryResult = { ok: true; query: AgingQuery } | { ok: false; error: string };

const INVALID_BUCKET =
  "Invalid bucket. Use " + COLLECTIONS_AGING_BUCKET_PARAM + "=0-30|30-60|60-90|90-120|120+";

export function parseAgingQuery(request: Request): AgingQueryResult {
  const { searchParams } = new URL(request.url);
  return parseAgingSearchParams(searchParams);
}

export function parseAgingSearchParams(searchParams: URLSearchParams): AgingQueryResult {
  const bucketRaw = searchParams.get(COLLECTIONS_AGING_BUCKET_PARAM);
  const trimmedBucket = String(bucketRaw || "").trim();
  let bucket: CollectionsAgingBucketId | null = null;
  if (trimmedBucket && trimmedBucket !== "all") {
    bucket = parseAgingBucket(trimmedBucket);
    if (!bucket) return { ok: false, error: INVALID_BUCKET };
  }
  const q = emptyToNull(searchParams.get("q"));
  const custNum = emptyToNull(searchParams.get("custNum") || searchParams.get("customer"));
  const includeRaw = String(searchParams.get("includeInvoices") || "").trim().toLowerCase();
  const includeInvoices = includeRaw === "1" || includeRaw === "true" || includeRaw === "yes";
  const limit = clampInt(searchParams.get("limit"), 100, 1, 500);
  const offset = clampInt(searchParams.get("offset"), 0, 0, 1_000_000);
  return {
    ok: true,
    query: {
      bucket: bucket,
      q: q,
      custNum: custNum,
      includeInvoices: includeInvoices,
      limit: limit,
      offset: offset,
    },
  };
}

export function emptyAgingTotals(): AgingTotals {
  return { customerCount: 0, openAmount: 0, invoiceCount: 0 };
}

export function emptyAgingBucket(id: CollectionsAgingBucketId): AgingBucketCard {
  return {
    id: id,
    label: id,
    customerCount: 0,
    openAmount: 0,
    invoiceCount: 0,
    currency: "USD",
    href: lettersHrefForBucket(id),
    drillHref: agingDrillHrefForBucket(id),
  };
}

export function emptyAgingSummary(asOf: string): AgingSummaryResponse {
  const buckets: AgingBucketCard[] = [];
  for (let i = 0; i < COLLECTIONS_AGING_BUCKETS.length; i++) {
    buckets.push(emptyAgingBucket(COLLECTIONS_AGING_BUCKETS[i]));
  }
  return {
    asOf: asOf,
    source: { tables: COLLECTIONS_AGING_SOURCE_TABLES.slice() },
    buckets: buckets,
    totals: emptyAgingTotals(),
    unknownDueDate: emptyAgingTotals(),
    note: COLLECTIONS_AGING_NOTE,
    bucketParam: COLLECTIONS_AGING_BUCKET_PARAM,
    bucketValues: COLLECTIONS_AGING_BUCKETS.slice(),
  };
}

export function money(n: unknown) {
  const value = Number(n);
  return Number.isFinite(value) ? value : 0;
}

export function intCount(n: unknown) {
  const value = Number(n);
  return Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
}

export function textValue(value: unknown, fallback = "") {
  const out = String(value || "").trim();
  return out || fallback;
}

export function dateValue(value: unknown) {
  const out = String(value || "").trim().slice(0, 10);
  return out || null;
}

function emptyToNull(value: string | null) {
  const text = (value || "").trim();
  return text && text !== "all" ? text : null;
}

function clampInt(raw: string | null, fallback: number, min: number, max: number) {
  const parsed = parseInt(String(raw || ""), 10);
  if (!Number.isInteger(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}
