import { getSql } from "../db";
import {
  COLLECTIONS_AGING_BUCKETS,
  COLLECTIONS_AGING_NOTE,
  COLLECTIONS_AGING_SOURCE_TABLES,
  bucketForDaysPastDue,
  dateValue,
  emptyAgingSummary,
  emptyAgingTotals,
  intCount,
  money,
  textValue,
  type AgingCustomerRow,
  type AgingCustomersResponse,
  type AgingInvoiceRow,
  type AgingQuery,
  type AgingSummaryResponse,
  type AgingTotals,
} from "./aging";

function todayStamp() {
  return new Date().toISOString().slice(0, 10);
}

function asTotals(row: Record<string, unknown> | undefined): AgingTotals {
  if (!row) return emptyAgingTotals();
  return {
    customerCount: intCount(row.customer_count),
    openAmount: money(row.open_amount),
    invoiceCount: intCount(row.invoice_count),
  };
}

function mapInvoice(row: Record<string, unknown>): AgingInvoiceRow {
  const days = intCount(row.days_past_due);
  const bucketRaw = textValue(row.bucket);
  const bucket =
    bucketRaw === "unknown" ? "unknown" : bucketForDaysPastDue(days);
  return {
    invoiceNum: textValue(row.invoice_num, ""),
    invoiceDate: dateValue(row.inv_date),
    dueDate: dateValue(row.due_date),
    balance: money(row.balance),
    daysPastDue: days,
    bucket: bucket,
    terms: textValue(row.terms, "Unknown"),
    branch: textValue(row.branch, "Unknown"),
  };
}

function mapCustomer(row: Record<string, unknown>): AgingCustomerRow {
  const maxDays = intCount(row.max_days_past_due);
  return {
    custNum: textValue(row.cust_num, "Unknown"),
    customer: textValue(row.customer, textValue(row.cust_num, "Unknown")),
    salesman: textValue(row.salesman, "Unknown"),
    branch: textValue(row.branch, "Unknown"),
    openAmount: money(row.open_amount),
    totalOpenAmount: money(row.total_open_amount),
    invoiceCount: intCount(row.invoice_count),
    maxDaysPastDue: maxDays,
    oldestBucket: bucketForDaysPastDue(maxDays),
  };
}

export async function loadAgingSummary(companyTag: string | null): Promise<AgingSummaryResponse> {
  const tag = String(companyTag || "").trim() || null;
  const sql = getSql();
  const rows = await sql`
    WITH parsed AS (
      SELECT
        COALESCE(NULLIF(TRIM(ar.cust_num), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust_num,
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
      LEFT JOIN public.nte_invoice_h h
        ON NULLIF(TRIM(h.invoice_num), '') = NULLIF(TRIM(ar.invoice_num), '')
        AND (${tag}::text IS NULL OR TRIM(h.tenant_id::text) = ${tag})
      WHERE 1=1
        AND (${tag}::text IS NULL OR TRIM(ar.tenant_id::text) = ${tag})
    ),
    computed AS (
      SELECT
        cust_num,
        balance,
        CASE
          WHEN due_date IS NULL THEN 'unknown'
          WHEN GREATEST(0, CURRENT_DATE - due_date) <= 30 THEN '0-30'
          WHEN GREATEST(0, CURRENT_DATE - due_date) <= 60 THEN '30-60'
          WHEN GREATEST(0, CURRENT_DATE - due_date) <= 90 THEN '60-90'
          WHEN GREATEST(0, CURRENT_DATE - due_date) <= 120 THEN '90-120'
          ELSE '120+'
        END as bucket
      FROM parsed
      WHERE balance > 0
    )
    SELECT kind, label, invoice_count, customer_count, open_amount, as_of
    FROM (
      SELECT
        'bucket'::text as kind,
        bucket as label,
        COUNT(*)::int as invoice_count,
        COUNT(DISTINCT cust_num)::int as customer_count,
        COALESCE(SUM(balance), 0) as open_amount,
        CURRENT_DATE::text as as_of
      FROM computed
      GROUP BY bucket
      UNION ALL
      SELECT
        'total',
        'all',
        COUNT(*)::int,
        COUNT(DISTINCT cust_num)::int,
        COALESCE(SUM(balance), 0),
        CURRENT_DATE::text
      FROM computed
      WHERE bucket <> 'unknown'
      UNION ALL
      SELECT
        'unknown',
        'unknown',
        COUNT(*)::int,
        COUNT(DISTINCT cust_num)::int,
        COALESCE(SUM(balance), 0),
        CURRENT_DATE::text
      FROM computed
      WHERE bucket = 'unknown'
    ) x
  `;

  const asOf = rows.length ? textValue(rows[0].as_of, todayStamp()) : todayStamp();
  const summary = emptyAgingSummary(asOf);
  const byId: Record<string, (typeof summary.buckets)[0]> = {};
  for (let i = 0; i < summary.buckets.length; i++) {
    byId[summary.buckets[i].id] = summary.buckets[i];
  }
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i] as Record<string, unknown>;
    const kind = textValue(row.kind);
    const label = textValue(row.label);
    const totals = asTotals(row);
    if (kind === "total") {
      summary.totals = totals;
    } else if (kind === "unknown") {
      summary.unknownDueDate = totals;
    } else if (kind === "bucket" && byId[label]) {
      byId[label].customerCount = totals.customerCount;
      byId[label].openAmount = totals.openAmount;
      byId[label].invoiceCount = totals.invoiceCount;
    }
  }
  return summary;
}

export async function loadAgingCustomers(
  companyTag: string | null,
  query: AgingQuery
): Promise<AgingCustomersResponse> {
  const tag = String(companyTag || "").trim() || null;
  const sql = getSql();
  const bucket = query.bucket;
  const q = query.q;
  const custNum = query.custNum;
  const limit = query.limit;
  const offset = query.offset;

  const [countRows, customerRows] = await Promise.all([
    sql`
      WITH parsed AS (
        SELECT
          COALESCE(NULLIF(TRIM(ar.cust_num), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust_num,
          COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(ar.shipto), ''), NULLIF(TRIM(ar.cust_num), ''), 'Unknown') as customer,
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
        LEFT JOIN public.nte_invoice_h h
          ON NULLIF(TRIM(h.invoice_num), '') = NULLIF(TRIM(ar.invoice_num), '')
          AND (${tag}::text IS NULL OR TRIM(h.tenant_id::text) = ${tag})
        WHERE 1=1
          AND (${tag}::text IS NULL OR TRIM(ar.tenant_id::text) = ${tag})
      ),
      computed AS (
        SELECT
          cust_num,
          customer,
          balance,
          CASE
            WHEN due_date IS NULL THEN 'unknown'
            WHEN GREATEST(0, CURRENT_DATE - due_date) <= 30 THEN '0-30'
            WHEN GREATEST(0, CURRENT_DATE - due_date) <= 60 THEN '30-60'
            WHEN GREATEST(0, CURRENT_DATE - due_date) <= 90 THEN '60-90'
            WHEN GREATEST(0, CURRENT_DATE - due_date) <= 120 THEN '90-120'
            ELSE '120+'
          END as bucket
        FROM parsed
        WHERE balance > 0
      )
      SELECT
        COUNT(*)::int as customer_count,
        COALESCE(SUM(open_amount), 0) as open_amount,
        CURRENT_DATE::text as as_of
      FROM (
        SELECT
          cust_num,
          SUM(CASE WHEN ((${bucket}::text IS NULL AND bucket <> 'unknown') OR bucket = ${bucket}) THEN balance ELSE 0 END) as open_amount
        FROM computed
        WHERE (${q}::text IS NULL OR LOWER(cust_num) LIKE '%' || LOWER(${q}) || '%' OR LOWER(customer) LIKE '%' || LOWER(${q}) || '%')
          AND (${custNum}::text IS NULL OR LOWER(cust_num) = LOWER(${custNum}))
        GROUP BY cust_num
        HAVING SUM(CASE WHEN ((${bucket}::text IS NULL AND bucket <> 'unknown') OR bucket = ${bucket}) THEN balance ELSE 0 END) > 0
      ) s
    `,
    sql`
      WITH parsed AS (
        SELECT
          COALESCE(NULLIF(TRIM(ar.cust_num), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust_num,
          COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(ar.shipto), ''), NULLIF(TRIM(ar.cust_num), ''), 'Unknown') as customer,
          COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), NULLIF(TRIM(ar.slsmn), ''), 'Unknown') as salesman,
          COALESCE(NULLIF(TRIM(ar.branch), ''), NULLIF(TRIM(h.branch), ''), 'Unknown') as branch,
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
        LEFT JOIN public.nte_invoice_h h
          ON NULLIF(TRIM(h.invoice_num), '') = NULLIF(TRIM(ar.invoice_num), '')
          AND (${tag}::text IS NULL OR TRIM(h.tenant_id::text) = ${tag})
        WHERE 1=1
          AND (${tag}::text IS NULL OR TRIM(ar.tenant_id::text) = ${tag})
      ),
      computed AS (
        SELECT
          cust_num,
          customer,
          salesman,
          branch,
          balance,
          CASE WHEN due_date IS NULL THEN NULL ELSE GREATEST(0, CURRENT_DATE - due_date) END as days_past_due,
          CASE
            WHEN due_date IS NULL THEN 'unknown'
            WHEN GREATEST(0, CURRENT_DATE - due_date) <= 30 THEN '0-30'
            WHEN GREATEST(0, CURRENT_DATE - due_date) <= 60 THEN '30-60'
            WHEN GREATEST(0, CURRENT_DATE - due_date) <= 90 THEN '60-90'
            WHEN GREATEST(0, CURRENT_DATE - due_date) <= 120 THEN '90-120'
            ELSE '120+'
          END as bucket
        FROM parsed
        WHERE balance > 0
      )
      SELECT
        cust_num,
        MAX(customer) as customer,
        MAX(salesman) as salesman,
        MAX(branch) as branch,
        SUM(CASE WHEN ((${bucket}::text IS NULL AND bucket <> 'unknown') OR bucket = ${bucket}) THEN balance ELSE 0 END) as open_amount,
        SUM(CASE WHEN bucket <> 'unknown' THEN balance ELSE 0 END) as total_open_amount,
        SUM(CASE WHEN ((${bucket}::text IS NULL AND bucket <> 'unknown') OR bucket = ${bucket}) THEN 1 ELSE 0 END)::int as invoice_count,
        COALESCE(MAX(CASE WHEN ((${bucket}::text IS NULL AND bucket <> 'unknown') OR bucket = ${bucket}) THEN days_past_due ELSE NULL END), 0)::int as max_days_past_due
      FROM computed
      WHERE (${q}::text IS NULL OR LOWER(cust_num) LIKE '%' || LOWER(${q}) || '%' OR LOWER(customer) LIKE '%' || LOWER(${q}) || '%')
        AND (${custNum}::text IS NULL OR LOWER(cust_num) = LOWER(${custNum}))
      GROUP BY cust_num
      HAVING SUM(CASE WHEN ((${bucket}::text IS NULL AND bucket <> 'unknown') OR bucket = ${bucket}) THEN balance ELSE 0 END) > 0
      ORDER BY open_amount DESC, max_days_past_due DESC, cust_num
      LIMIT ${limit} OFFSET ${offset}
    `,
  ]);

  const countRow = (countRows[0] || {}) as Record<string, unknown>;
  const asOf = textValue(countRow.as_of, todayStamp());
  const customers: AgingCustomerRow[] = [];
  for (let i = 0; i < customerRows.length; i++) {
    customers.push(mapCustomer(customerRows[i] as Record<string, unknown>));
  }

  if (query.includeInvoices && customers.length) {
    const keys: string[] = [];
    for (let i = 0; i < customers.length; i++) keys.push(customers[i].custNum);
    const keyCsv = keys.join(",");
    const invoiceRows = await sql`
      WITH parsed AS (
        SELECT
          COALESCE(NULLIF(TRIM(ar.cust_num), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust_num,
          NULLIF(TRIM(ar.invoice_num), '') as invoice_num,
          COALESCE(NULLIF(TRIM(ar.terms), ''), 'Unknown') as terms,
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
          ON NULLIF(TRIM(h.invoice_num), '') = NULLIF(TRIM(ar.invoice_num), '')
          AND (${tag}::text IS NULL OR TRIM(h.tenant_id::text) = ${tag})
        WHERE 1=1
          AND (${tag}::text IS NULL OR TRIM(ar.tenant_id::text) = ${tag})
      ),
      computed AS (
        SELECT
          cust_num,
          invoice_num,
          terms,
          branch,
          balance,
          inv_date,
          due_date,
          CASE WHEN due_date IS NULL THEN NULL ELSE GREATEST(0, CURRENT_DATE - due_date) END as days_past_due,
          CASE
            WHEN due_date IS NULL THEN 'unknown'
            WHEN GREATEST(0, CURRENT_DATE - due_date) <= 30 THEN '0-30'
            WHEN GREATEST(0, CURRENT_DATE - due_date) <= 60 THEN '30-60'
            WHEN GREATEST(0, CURRENT_DATE - due_date) <= 90 THEN '60-90'
            WHEN GREATEST(0, CURRENT_DATE - due_date) <= 120 THEN '90-120'
            ELSE '120+'
          END as bucket
        FROM parsed
        WHERE balance > 0
      )
      SELECT
        cust_num,
        invoice_num,
        inv_date,
        due_date,
        balance,
        days_past_due,
        bucket,
        terms,
        branch
      FROM computed
      WHERE ((${bucket}::text IS NULL AND bucket <> 'unknown') OR bucket = ${bucket})
        AND cust_num IN (SELECT TRIM(x) FROM unnest(string_to_array(${keyCsv}::text, ',')) AS x)
      ORDER BY days_past_due DESC, balance DESC
      LIMIT 2000
    `;
    const byCust: Record<string, AgingInvoiceRow[]> = {};
    for (let i = 0; i < invoiceRows.length; i++) {
      const row = invoiceRows[i] as Record<string, unknown>;
      const key = textValue(row.cust_num, "Unknown");
      if (!byCust[key]) byCust[key] = [];
      byCust[key].push(mapInvoice(row));
    }
    for (let i = 0; i < customers.length; i++) {
      customers[i].invoices = byCust[customers[i].custNum] || [];
    }
  }

  return {
    asOf: asOf,
    bucket: bucket,
    source: { tables: COLLECTIONS_AGING_SOURCE_TABLES.slice() },
    customerCount: intCount(countRow.customer_count),
    openAmount: money(countRow.open_amount),
    customers: customers,
    limit: limit,
    offset: offset,
    note: COLLECTIONS_AGING_NOTE,
    bucketParam: "bucket",
    bucketValues: COLLECTIONS_AGING_BUCKETS.slice(),
  };
}
