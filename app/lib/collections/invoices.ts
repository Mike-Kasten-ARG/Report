import { getSql } from "../db";
import { num } from "../arQuery";
import type { CollectionsBucket } from "./buckets";
import {
  dateField,
  groupInvoicesByCustomer,
  textField,
  type LetterInvoice,
  type LetterInvoicesPayload,
} from "./invoiceShape";
import {
  LETTER_INVOICE_SLICE_MAX,
  LETTER_WORKLIST_LITE_MAX,
  letterBucketFromDaysPastDue,
  liteWorklistCustomer,
  type LetterLoadMode,
} from "./letterLoad";

function totalsFromCustomers(customers: LetterInvoicesPayload["customers"]): { invoiceCount: number; balance: number } {
  let invoiceCount = 0;
  let balance = 0;
  for (let j = 0; j < customers.length; j++) {
    invoiceCount += customers[j].invoiceCount || customers[j].invoices.length;
    balance += customers[j].balance;
  }
  return { invoiceCount: invoiceCount, balance: balance };
}

function invoicesFromRows(rows: any[]): LetterInvoice[] {
  const invoices: LetterInvoice[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row: any = rows[i];
    const invoiceNum = textField(row.invoice_num);
    if (!invoiceNum) continue;
    invoices.push({
      id: invoiceNum,
      invoiceNum: invoiceNum,
      customerId: textField(row.cust_num) || textField(row.customer) || "Unknown",
      customerName: textField(row.customer) || textField(row.cust_num) || "Unknown",
      branch: textField(row.branch),
      dueDate: dateField(row.due_date),
      invoiceDate: dateField(row.inv_date),
      balance: num(row.balance),
      bucket: textField(row.age_bucket),
      daysPastDue: row.days_past_due == null ? null : num(row.days_past_due),
      status: textField(row.status) || "Open",
    });
  }
  return invoices;
}

/**
 * Open AR for Letters. Core skips invoice_h and nested invoice rows so ?bucket= drills
 * paint a lite worklist; slices/full return invoice lines without the header join.
 */
export async function loadLetterCustomersByBucket(opts: {
  companyTag: string | null;
  bucket: CollectionsBucket | null;
  mode?: LetterLoadMode;
}): Promise<LetterInvoicesPayload> {
  const sql = getSql();
  const companyTag = opts.companyTag;
  const bucket = opts.bucket;
  const mode = opts.mode || "full";
  const liteMax = LETTER_WORKLIST_LITE_MAX;
  const sliceMax = LETTER_INVOICE_SLICE_MAX;

  if (mode === "core") {
    const rows = await sql`
      WITH parsed AS (
        SELECT
          NULLIF(TRIM(ar.invoice_num), '') as invoice_num,
          COALESCE(NULLIF(TRIM(ar.shipto), ''), NULLIF(TRIM(ar.cust_num), ''), 'Unknown') as customer,
          COALESCE(NULLIF(TRIM(ar.cust_num), ''), 'Unknown') as cust_num,
          COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ar.balance), '[,[:space:]]', '', 'g'), '')::numeric, 0) as balance,
          CASE
            WHEN NULLIF(TRIM(ar.due_date), '') IS NULL THEN NULL
            WHEN TRIM(ar.due_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(ar.due_date)::timestamp::date
            WHEN TRIM(ar.due_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(ar.due_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
            WHEN TRIM(ar.due_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(ar.due_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
            WHEN TRIM(ar.due_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(ar.due_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
            WHEN TRIM(ar.due_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(ar.due_date) from '^[0-9]{8}'), 'YYYYMMDD')
            ELSE NULL
          END as due_date,
          CASE
            WHEN NULLIF(TRIM(ar.invoice_date), '') IS NULL THEN NULL
            WHEN TRIM(ar.invoice_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(ar.invoice_date)::timestamp::date
            WHEN TRIM(ar.invoice_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(ar.invoice_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
            WHEN TRIM(ar.invoice_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(ar.invoice_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
            WHEN TRIM(ar.invoice_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(ar.invoice_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
            WHEN TRIM(ar.invoice_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(ar.invoice_date) from '^[0-9]{8}'), 'YYYYMMDD')
            ELSE NULL
          END as inv_date
        FROM public.nte_accounting_open_ar ar
        WHERE 1=1
          AND (${companyTag}::text IS NULL OR TRIM(ar.tenant_id::text) = ${companyTag})
          AND NULLIF(TRIM(ar.invoice_num), '') IS NOT NULL
      ),
      computed AS (
        SELECT
          *,
          CASE
            WHEN due_date IS NOT NULL THEN GREATEST(0, CURRENT_DATE - due_date)
            WHEN inv_date IS NOT NULL THEN GREATEST(0, CURRENT_DATE - inv_date)
            ELSE NULL
          END as days_past_due
        FROM parsed
      ),
      bucketed AS (
        SELECT
          *,
          CASE
            WHEN days_past_due IS NULL THEN 'Unknown'
            WHEN days_past_due <= 30 THEN '0-30'
            WHEN days_past_due <= 60 THEN '30-60'
            WHEN days_past_due <= 90 THEN '60-90'
            WHEN days_past_due <= 120 THEN '90-120'
            ELSE '120+'
          END as age_bucket
        FROM computed
      )
      SELECT
        cust_num,
        MAX(customer) as customer,
        COUNT(*)::int as invoice_count,
        COALESCE(SUM(balance), 0) as balance,
        MAX(days_past_due) as max_days_past_due
      FROM bucketed
      WHERE (${bucket}::text IS NULL OR age_bucket = ${bucket})
      GROUP BY cust_num
      ORDER BY COALESCE(SUM(balance), 0) DESC NULLS LAST, MAX(customer), cust_num
      LIMIT ${liteMax}
    `;

    const customers: LetterInvoicesPayload["customers"] = [];
    for (let i = 0; i < rows.length; i++) {
      const row: any = rows[i];
      const id = textField(row.cust_num) || textField(row.customer) || "Unknown";
      const name = textField(row.customer) || id;
      const days = row.max_days_past_due == null ? null : num(row.max_days_past_due);
      customers.push(
        liteWorklistCustomer({
          id: id,
          name: name,
          invoiceCount: num(row.invoice_count),
          balance: num(row.balance),
          bucket: letterBucketFromDaysPastDue(days),
          daysPastDue: days,
        })
      );
    }
    const totals = totalsFromCustomers(customers);
    return {
      bucket: bucket,
      source: "letters-open-ar-core",
      partial: "core",
      customers: customers,
      invoiceCount: totals.invoiceCount,
      balance: totals.balance,
    };
  }

  const rows = await sql`
    WITH parsed AS (
      SELECT
        NULLIF(TRIM(ar.invoice_num), '') as invoice_num,
        COALESCE(NULLIF(TRIM(ar.shipto), ''), NULLIF(TRIM(ar.cust_num), ''), 'Unknown') as customer,
        COALESCE(NULLIF(TRIM(ar.cust_num), ''), 'Unknown') as cust_num,
        COALESCE(NULLIF(TRIM(ar.branch), ''), 'Unknown') as branch,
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
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(ar.tenant_id::text) = ${companyTag})
        AND NULLIF(TRIM(ar.invoice_num), '') IS NOT NULL
    ),
    computed AS (
      SELECT
        *,
        CASE
          WHEN due_date IS NOT NULL THEN GREATEST(0, CURRENT_DATE - due_date)
          WHEN inv_date IS NOT NULL THEN GREATEST(0, CURRENT_DATE - inv_date)
          ELSE NULL
        END as days_past_due
      FROM parsed
    ),
    bucketed AS (
      SELECT
        *,
        CASE
          WHEN days_past_due IS NULL THEN 'Unknown'
          WHEN days_past_due <= 30 THEN '0-30'
          WHEN days_past_due <= 60 THEN '30-60'
          WHEN days_past_due <= 90 THEN '60-90'
          WHEN days_past_due <= 120 THEN '90-120'
          ELSE '120+'
        END as age_bucket,
        CASE WHEN due_date IS NOT NULL AND due_date < CURRENT_DATE THEN 'Overdue' ELSE 'Current' END as status
      FROM computed
    )
    SELECT
      invoice_num,
      customer,
      cust_num,
      branch,
      due_date,
      inv_date,
      balance,
      age_bucket,
      days_past_due,
      status
    FROM bucketed
    WHERE (${bucket}::text IS NULL OR age_bucket = ${bucket})
    ORDER BY balance DESC NULLS LAST, customer, invoice_num
    LIMIT ${sliceMax}
  `;

  const invoices = invoicesFromRows(rows);
  const customers = groupInvoicesByCustomer(invoices);
  const totals = totalsFromCustomers(customers);
  return {
    bucket: bucket,
    source: mode === "slices" ? "letters-open-ar-slices" : "letters-open-ar",
    partial: mode === "slices" ? "slices" : "full",
    customers: customers,
    invoiceCount: totals.invoiceCount,
    balance: totals.balance,
  };
}
