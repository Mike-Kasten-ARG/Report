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

export async function loadLetterCustomersByBucket(opts: {
  companyTag: string | null;
  bucket: CollectionsBucket | null;
  lite?: boolean;
}): Promise<LetterInvoicesPayload> {
  const sql = getSql();
  const companyTag = opts.companyTag;
  const bucket = opts.bucket;
  const lite = opts.lite === true;
  const limit = lite ? 300 : 2000;
  const rows = await sql`
    WITH parsed AS (
      SELECT
        NULLIF(TRIM(ar.invoice_num), '') as invoice_num,
        COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(ar.shipto), ''), NULLIF(TRIM(ar.cust_num), ''), 'Unknown') as customer,
        COALESCE(NULLIF(TRIM(ar.cust_num), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust_num,
        COALESCE(NULLIF(TRIM(ar.branch), ''), NULLIF(TRIM(h.branch), ''), 'Unknown') as branch,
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
    LIMIT ${limit}
  `;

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

  const customers = groupInvoicesByCustomer(invoices);
  let invoiceCount = 0;
  let balance = 0;
  for (let j = 0; j < customers.length; j++) {
    invoiceCount += customers[j].invoices.length;
    balance += customers[j].balance;
  }

  return {
    bucket: bucket,
    source: "letters-open-ar",
    customers: customers,
    invoiceCount: invoiceCount,
    balance: balance,
    truncated: rows.length >= limit,
    lite: lite,
  };
}
