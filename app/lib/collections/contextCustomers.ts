import { getSql } from "../db";
import { num } from "../arQuery";
import { parseCollectionsBucket, type CollectionsBucket } from "./buckets";
import { resolveNteTags, tenantCustKey, type ScopeTagOpts } from "../tenantScopeQuery";
import type { TenantScope } from "../tenant-scope";

export { COLLECTIONS_BUCKETS } from "./buckets";
export type { CollectionsBucket };

export type ContextInvoice = {
  invoiceNum: string;
  dueDate: string | null;
  invoiceDate: string | null;
  balance: number;
  bucket: string;
  daysPastDue: number | null;
};

export type ContextCustomer = {
  id: string;
  name: string;
  invoiceCount: number;
  balance: number;
  invoices: ContextInvoice[];
  tenantTag?: string;
};

function textField(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

function dateField(value: unknown): string | null {
  if (value instanceof Date && !isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  const raw = String(value == null ? "" : value).trim();
  if (!raw) return null;
  return raw.slice(0, 10);
}

export async function loadContextCustomers(opts: {
  companyTag?: string | null;
  tenantTags?: string[];
  scope?: TenantScope;
  bucket: CollectionsBucket | null;
  q?: string | null;
} & ScopeTagOpts): Promise<{
  bucket: CollectionsBucket | null;
  customers: ContextCustomer[];
  invoiceCount: number;
  balance: number;
  source: string;
}> {
  const sql = getSql();
  const tenantTags = resolveNteTags(opts);
  const bucket = opts.bucket;
  const q = String(opts.q || "").trim().toLowerCase() || null;
  const rows = await sql`
    WITH parsed AS (
      SELECT
        NULLIF(TRIM(ar.invoice_num), '') as invoice_num,
        COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(ar.shipto), ''), NULLIF(TRIM(ar.cust_num), ''), 'Unknown') as customer,
        COALESCE(NULLIF(TRIM(ar.cust_num), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust_num,
        TRIM(ar.tenant_id::text) as tenant_tag,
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
      -- One header per invoice: (tenant, invoice_num) on nte_invoice_h is not unique.
      LEFT JOIN LATERAL (
        SELECT hdr.cust_nm, hdr.cust_num
        FROM public.nte_invoice_h hdr
        WHERE NULLIF(TRIM(hdr.invoice_num), '') = NULLIF(TRIM(ar.invoice_num), '')
          AND TRIM(hdr.tenant_id::text) = TRIM(ar.tenant_id::text)
          AND TRIM(hdr.tenant_id::text) = ANY(${tenantTags}::text[])
        ORDER BY
          CASE WHEN NULLIF(TRIM(hdr.cust_nm), '') IS NULL THEN 1 ELSE 0 END,
          NULLIF(TRIM(hdr.cust_nm), ''),
          NULLIF(TRIM(hdr.cust_num), '')
        LIMIT 1
      ) h ON TRUE
      WHERE 1=1
        AND TRIM(ar.tenant_id::text) = ANY(${tenantTags}::text[])
        AND NULLIF(TRIM(ar.invoice_num), '') IS NOT NULL
        AND COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ar.balance), '[,[:space:]]', '', 'g'), '')::numeric, 0) > 0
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
      invoice_num,
      customer,
      cust_num,
      tenant_tag,
      due_date,
      inv_date,
      balance,
      age_bucket,
      days_past_due
    FROM (
      SELECT
        invoice_num,
        customer,
        cust_num,
        tenant_tag,
        due_date,
        inv_date,
        balance,
        age_bucket,
        days_past_due,
        ROW_NUMBER() OVER (
          PARTITION BY tenant_tag
          ORDER BY balance DESC NULLS LAST, customer, invoice_num
        ) as rn
      FROM bucketed
      WHERE (${bucket}::text IS NULL OR age_bucket = ${bucket}::text)
        AND (
          ${q}::text IS NULL
          OR LOWER(customer) LIKE '%' || ${q}::text || '%'
          OR LOWER(cust_num) LIKE '%' || ${q}::text || '%'
          OR LOWER(invoice_num) LIKE '%' || ${q}::text || '%'
        )
    ) ranked
    WHERE rn <= 2000
    ORDER BY balance DESC NULLS LAST, customer, invoice_num
  `;

  const byId: Record<string, ContextCustomer> = {};
  const customers: ContextCustomer[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row: any = rows[i];
    const invoiceNum = textField(row.invoice_num);
    if (!invoiceNum) continue;
    const customerId = textField(row.cust_num) || textField(row.customer) || "Unknown";
    const tenantTag = textField(row.tenant_tag);
    const mapKey = tenantTag ? tenantCustKey(tenantTag, customerId) : customerId;
    const customerName = textField(row.customer) || customerId;
    let customer = byId[mapKey];
    if (!customer) {
      customer = {
        id: customerId,
        name: customerName,
        invoiceCount: 0,
        balance: 0,
        invoices: [],
        tenantTag: tenantTag || undefined,
      };
      byId[mapKey] = customer;
      customers.push(customer);
    }
    const balance = num(row.balance);
    customer.invoices.push({
      invoiceNum: invoiceNum,
      dueDate: dateField(row.due_date),
      invoiceDate: dateField(row.inv_date),
      balance: balance,
      bucket: textField(row.age_bucket),
      daysPastDue: row.days_past_due == null ? null : num(row.days_past_due),
    });
    customer.invoiceCount += 1;
    customer.balance += balance;
  }

  let invoiceCount = 0;
  let balance = 0;
  for (let j = 0; j < customers.length; j++) {
    invoiceCount += customers[j].invoiceCount;
    balance += customers[j].balance;
  }

  return {
    bucket: bucket,
    customers: customers,
    invoiceCount: invoiceCount,
    balance: balance,
    source: "open-ar",
  };
}

/** Same ?bucket= contract as Collection Letters. */
export function parseContextBucket(value: unknown): CollectionsBucket | null {
  return parseCollectionsBucket(value);
}
