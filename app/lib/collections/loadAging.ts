import { getSql } from "../db";
import {
  COLLECTIONS_AGING_NOTE,
  agingBucketSqlBounds,
  agingInvoiceFromSql,
  agingSummaryFromBucketRows,
  buildAgingBucketDetail,
  buildAgingSummary,
  type CollectionsAgingBucketId,
  type CollectionsAgingBucketSqlRow,
  type CollectionsAgingFilters,
  type CollectionsAgingInvoice,
} from "./aging";

export const COLLECTIONS_AGING_INVOICE_MAX = 20000;
export const COLLECTIONS_AGING_LITE_INVOICE_MAX = 300;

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

function asRecord(row: unknown): Record<string, unknown> {
  if (row && typeof row === "object") return row as Record<string, unknown>;
  return {};
}

export async function loadOpenArAgingInvoices(opts: LoadOpenArAgingOpts): Promise<CollectionsAgingLoadResult> {
  const companyTag = String(opts.companyTag || "").trim() || null;
  const bucket = opts.bucket || null;
  const lite = opts.lite === true;
  const bounds = bucket ? agingBucketSqlBounds(bucket) : null;
  const minDays = bounds ? bounds.minDays : null;
  const maxDaysExclusive = bounds ? bounds.maxDaysExclusive : null;
  const includeUnknownDue = bounds ? bounds.includeUnknownDue : true;
  const limit = Math.max(
    1,
    Math.min(
      COLLECTIONS_AGING_INVOICE_MAX,
      opts.limit != null ? opts.limit : lite ? COLLECTIONS_AGING_LITE_INVOICE_MAX : COLLECTIONS_AGING_INVOICE_MAX
    )
  );
  const empty: CollectionsAgingLoadResult = {
    asOf: null,
    invoices: [],
    source: "empty",
    truncated: false,
    note: COLLECTIONS_AGING_NOTE,
  };
  try {
    const sql = getSql();
    const rows = await sql`
      SELECT
        CURRENT_DATE::text as as_of,
        x.invoice_num,
        x.inv_date,
        x.due_date,
        CASE WHEN x.due_date IS NULL THEN NULL ELSE CURRENT_DATE - x.due_date END as days_past_due_raw,
        x.customer_key,
        x.customer_name,
        x.balance,
        x.total_amount,
        x.terms,
        x.branch,
        x.salesman,
        x.cust_po
      FROM (
        SELECT
          NULLIF(TRIM(ar.invoice_num), '') as invoice_num,
          COALESCE(NULLIF(TRIM(ar.cust_num), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as customer_key,
          COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(ar.shipto), ''), NULLIF(TRIM(ar.cust_num), ''), 'Unknown') as customer_name,
          COALESCE(NULLIF(TRIM(ar.branch), ''), NULLIF(TRIM(h.branch), ''), 'Unknown') as branch,
          COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), NULLIF(TRIM(ar.slsmn), ''), 'Unknown') as salesman,
          COALESCE(NULLIF(TRIM(ar.terms), ''), 'Unknown') as terms,
          COALESCE(NULLIF(TRIM(ar.cust_po), ''), '') as cust_po,
          COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ar.total_amount), '[,[:space:]]', '', 'g'), '')::numeric, 0) as total_amount,
          COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ar.balance), '[,[:space:]]', '', 'g'), '')::numeric, 0) as balance,
          CASE
            WHEN NULLIF(TRIM(ar.invoice_date), '') IS NULL THEN NULL
            WHEN TRIM(ar.invoice_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(ar.invoice_date)::timestamp::date
            WHEN TRIM(ar.invoice_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(ar.invoice_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
            WHEN TRIM(ar.invoice_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(ar.invoice_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
            WHEN TRIM(ar.invoice_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(ar.invoice_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
            WHEN TRIM(ar.invoice_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(ar.invoice_date) from '^[0-9]{8}'), 'YYYYMMDD')
            ELSE NULL
          END as inv_date,
          CASE
            WHEN NULLIF(TRIM(ar.due_date), '') IS NULL THEN NULL
            WHEN TRIM(ar.due_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(ar.due_date)::timestamp::date
            WHEN TRIM(ar.due_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(ar.due_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
            WHEN TRIM(ar.due_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(ar.due_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
            WHEN TRIM(ar.due_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(ar.due_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
            WHEN TRIM(ar.due_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(ar.due_date) from '^[0-9]{8}'), 'YYYYMMDD')
            ELSE NULL
          END as due_date
        FROM public.nte_accounting_open_ar ar
        LEFT JOIN public.nte_invoice_h h
          ON (${lite}::boolean IS NOT TRUE)
          AND NULLIF(TRIM(h.invoice_num), '') = NULLIF(TRIM(ar.invoice_num), '')
          AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        WHERE 1=1
          AND (${companyTag}::text IS NULL OR TRIM(ar.tenant_id::text) = ${companyTag})
      ) x
      WHERE x.balance > 0
        AND (
          ${bucket}::text IS NULL
          OR (
            (x.due_date IS NULL AND ${includeUnknownDue}::boolean)
            OR (
              x.due_date IS NOT NULL
              AND GREATEST(0, CURRENT_DATE - x.due_date) >= ${minDays}::int
              AND (${maxDaysExclusive}::int IS NULL OR GREATEST(0, CURRENT_DATE - x.due_date) < ${maxDaysExclusive}::int)
            )
          )
        )
      ORDER BY CASE WHEN x.due_date IS NULL THEN NULL ELSE CURRENT_DATE - x.due_date END DESC NULLS LAST, x.customer_name, x.invoice_num
      LIMIT ${limit}
    `;
    const invoices: CollectionsAgingInvoice[] = [];
    let asOf: string | null = null;
    for (let i = 0; i < rows.length; i++) {
      const raw = asRecord(rows[i]);
      if (!asOf && raw.as_of) asOf = String(raw.as_of).slice(0, 10);
      const invoice = agingInvoiceFromSql(raw);
      if (!invoice.invoiceNum && invoice.customerKey === "Unknown" && invoice.balance <= 0) continue;
      invoices.push(invoice);
    }
    return {
      asOf: asOf,
      invoices: invoices,
      source: invoices.length ? "ar-open" : "empty",
      truncated: rows.length >= limit,
      note: COLLECTIONS_AGING_NOTE,
    };
  } catch (e) {
    const message = e instanceof Error && e.message ? e.message : "Failed to load open AR aging.";
    console.error("loadOpenArAgingInvoices", message);
    return { ...empty, error: message };
  }
}

function agingFiltersActive(filters?: CollectionsAgingFilters) {
  const q = String((filters && filters.q) || "").trim();
  const customer = String((filters && filters.customer) || "").trim().toLowerCase();
  return Boolean(q || (customer && customer !== "all"));
}

async function loadCollectionsAgingSummaryAggregated(companyTag: string) {
  const tag = String(companyTag || "").trim() || null;
  const empty = agingSummaryFromBucketRows([]);
  try {
    const sql = getSql();
    const rows = await sql`
      WITH parsed AS (
        SELECT
          COALESCE(NULLIF(TRIM(ar.cust_num), ''), 'Unknown') as customer_key,
          COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ar.balance), '[,[:space:]]', '', 'g'), '')::numeric, 0) as balance,
          CASE
            WHEN NULLIF(TRIM(ar.due_date), '') IS NULL THEN NULL
            WHEN TRIM(ar.due_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(ar.due_date)::timestamp::date
            WHEN TRIM(ar.due_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(ar.due_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
            WHEN TRIM(ar.due_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(ar.due_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
            WHEN TRIM(ar.due_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(ar.due_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
            WHEN TRIM(ar.due_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(ar.due_date) from '^[0-9]{8}'), 'YYYYMMDD')
            ELSE NULL
          END as due_date
        FROM public.nte_accounting_open_ar ar
        WHERE 1=1
          AND (${tag}::text IS NULL OR TRIM(ar.tenant_id::text) = ${tag})
      ),
      open_rows AS (
        SELECT
          customer_key,
          balance,
          due_date,
          CASE
            WHEN due_date IS NULL THEN '0-30'
            WHEN GREATEST(0, CURRENT_DATE - due_date) < 30 THEN '0-30'
            WHEN GREATEST(0, CURRENT_DATE - due_date) < 60 THEN '30-60'
            WHEN GREATEST(0, CURRENT_DATE - due_date) < 90 THEN '60-90'
            WHEN GREATEST(0, CURRENT_DATE - due_date) < 120 THEN '90-120'
            ELSE '120+'
          END as bucket_id,
          CASE WHEN due_date IS NOT NULL AND CURRENT_DATE - due_date > 0 THEN 1 ELSE 0 END as is_overdue,
          CASE WHEN due_date IS NULL THEN 1 ELSE 0 END as unknown_due
        FROM parsed
        WHERE balance > 0
      )
      SELECT
        CURRENT_DATE::text as as_of,
        bucket_id,
        COALESCE(SUM(balance), 0) as balance,
        COUNT(*)::int as invoice_count,
        COUNT(DISTINCT customer_key)::int as customer_count,
        COALESCE(SUM(CASE WHEN is_overdue = 1 THEN balance ELSE 0 END), 0) as overdue_balance,
        COALESCE(SUM(is_overdue), 0)::int as overdue_invoice_count,
        COALESCE(SUM(CASE WHEN unknown_due = 1 THEN balance ELSE 0 END), 0) as unknown_due_balance,
        COALESCE(SUM(unknown_due), 0)::int as unknown_due_invoices,
        (SELECT COUNT(DISTINCT customer_key) FROM open_rows)::int as total_customer_count
      FROM open_rows
      GROUP BY bucket_id
    `;
    const mapped: CollectionsAgingBucketSqlRow[] = [];
    let asOf: string | null = null;
    let totalCustomerCount: number | null = null;
    for (let i = 0; i < rows.length; i++) {
      const raw = asRecord(rows[i]);
      if (!asOf && raw.as_of) asOf = String(raw.as_of).slice(0, 10);
      if (totalCustomerCount == null && raw.total_customer_count != null) {
        totalCustomerCount = Number(raw.total_customer_count);
      }
      mapped.push({
        bucketId: raw.bucket_id,
        balance: raw.balance,
        invoiceCount: raw.invoice_count,
        customerCount: raw.customer_count,
        overdueBalance: raw.overdue_balance,
        overdueInvoiceCount: raw.overdue_invoice_count,
        unknownDueDateBalance: raw.unknown_due_balance,
        unknownDueDateInvoices: raw.unknown_due_invoices,
        totalCustomerCount: raw.total_customer_count,
      });
    }
    const summary = agingSummaryFromBucketRows(mapped, {
      totalCustomerCount: totalCustomerCount == null ? undefined : totalCustomerCount,
    });
    return {
      asOf: asOf,
      source: summary.totals.invoiceCount ? ("ar-open" as const) : ("empty" as const),
      truncated: false,
      ...summary,
    };
  } catch (e) {
    const message = e instanceof Error && e.message ? e.message : "Failed to load open AR aging.";
    console.error("loadCollectionsAgingSummary", message);
    return {
      asOf: null,
      source: "empty" as const,
      truncated: false,
      error: message,
      buckets: empty.buckets,
      totals: empty.totals,
      basis: empty.basis,
      definitions: empty.definitions,
      note: empty.note,
    };
  }
}

export async function loadCollectionsAgingSummary(opts: {
  companyTag: string;
  filters?: CollectionsAgingFilters;
}) {
  if (agingFiltersActive(opts.filters)) {
    const loaded = await loadOpenArAgingInvoices({ companyTag: opts.companyTag, lite: true });
    const summary = buildAgingSummary(loaded.invoices, opts.filters);
    return {
      asOf: loaded.asOf,
      source: loaded.source,
      truncated: loaded.truncated,
      error: loaded.error,
      ...summary,
    };
  }
  return loadCollectionsAgingSummaryAggregated(opts.companyTag);
}

export async function loadCollectionsAgingBucket(opts: {
  companyTag: string;
  bucket: CollectionsAgingBucketId;
  filters?: CollectionsAgingFilters;
  lite?: boolean;
  limit?: number;
}) {
  const loaded = await loadOpenArAgingInvoices({
    companyTag: opts.companyTag,
    bucket: opts.bucket,
    lite: opts.lite,
    limit: opts.limit,
  });
  const detail = buildAgingBucketDetail(loaded.invoices, opts.bucket, opts.filters);
  return {
    asOf: loaded.asOf,
    source: loaded.source,
    truncated: loaded.truncated,
    lite: opts.lite === true,
    error: loaded.error,
    ...detail,
  };
}

