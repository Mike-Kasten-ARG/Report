/**
 * BI-02: AR Paid cold load. One scan of nte_accounting_invoice_paid (plus GL
 * adjustments) with a sargable text-year prefilter before to_date(), then the
 * same parsed BETWEEN as before so totals stay exact for the window.
 * Never ALTER nte_*.
 */
import { getSql } from "./db";
import { kpiSliceFromRow, type ArPaidSlice } from "./arPaidMerge";
import { labels, num } from "./arQuery";
import { textDateWindowLikeSets } from "./sqlTextDateWindow";
import { salesmanByTenantUnnest, type TenantScope } from "./tenant-scope";
import type { ArPaidQueryKey } from "./arPaidLoad";

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<any>;

function asRowArray(value: unknown): any[] {
  if (Array.isArray(value)) return value;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

export async function loadPaidSlice(
  scope: TenantScope,
  q: ArPaidQueryKey,
  sqlFn?: SqlFn
): Promise<ArPaidSlice> {
  const tenantTags = scope.tenantTags;
  const sm = salesmanByTenantUnnest(scope);
  const sql = sqlFn || (getSql() as unknown as SqlFn);
  const startDate = q.startDate;
  const endDate = q.endDate;
  const salesman = q.salesman;
  const branch = q.branch;
  const customer = q.customer;
  const discounted = q.discounted;
  const paidOnTime = q.paidOnTime;
  const gl = q.gl;
  const period = q.period;
  const likes = textDateWindowLikeSets(startDate, endDate);
  const prefixLikes = likes.prefix;
  const containsLikes = likes.contains;

  const [paidRows, glRows] = await Promise.all([
    sql`
        WITH bounded AS (
          SELECT
            NULLIF(TRIM(p.invoice_num), '') as invoice_num,
            COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as customer,
            COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust_num,
            TRIM(p.tenant_id::text) as tenant_tag,
            COALESCE(NULLIF(REPLACE(REPLACE(TRIM(p.amount), ',', ''), ' ', ''), '')::numeric, 0) as amount,
            COALESCE(NULLIF(REPLACE(REPLACE(TRIM(p.ap_cash), ',', ''), ' ', ''), '')::numeric, 0) as ap_cash,
            COALESCE(NULLIF(REPLACE(REPLACE(TRIM(p.disc_taken), ',', ''), ' ', ''), '')::numeric, 0) as disc_taken,
            COALESCE(NULLIF(REPLACE(REPLACE(TRIM(p.adj_taken), ',', ''), ' ', ''), '')::numeric, 0) as adj_taken,
            p.paid_date as paid_date_raw,
            p.invoice_date as invoice_date_raw,
            h.due_date as due_date_raw
          FROM public.nte_accounting_invoice_paid p
          INNER JOIN unnest(${sm.tags}::text[], ${sm.restricted}::bool[], ${sm.codesCsv}::text[]) AS s(tag, r, c)
            ON TRIM(p.tenant_id::text) = s.tag
          LEFT JOIN public.nte_invoice_h h ON h.tenant_id = p.tenant_id AND h.invoice_num = p.invoice_num
          WHERE 1=1
        AND TRIM(p.tenant_id::text) = ANY(${tenantTags}::text[])
        AND (${startDate}::date IS NULL OR (
          p.paid_date LIKE ANY(${prefixLikes}::text[])
          OR p.paid_date LIKE ANY(${containsLikes}::text[])
        ))
            AND (NOT s.r OR LOWER(TRIM(h.slsman)) = ANY(string_to_array(LOWER(s.c), ',')))
            AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
            AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
            AND (
              ${customer}::text IS NULL
              OR LOWER(COALESCE(NULLIF(TRIM(h.cust_num), ''), '')) = LOWER(${customer})
              OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${customer})
            )
        ),
        parsed AS (
          SELECT
            invoice_num,
            customer,
            cust_num,
            tenant_tag,
            amount,
            ap_cash,
            disc_taken,
            adj_taken,
            dt.inv_date,
            dt.paid_date,
            dt.due_date
          FROM bounded
          CROSS JOIN LATERAL (
            SELECT
              CASE
                WHEN NULLIF(TRIM(paid_date_raw), '') IS NULL THEN NULL::date
                WHEN TRIM(paid_date_raw) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}$' THEN to_date(TRIM(paid_date_raw), 'MM/DD/YYYY')
                WHEN TRIM(paid_date_raw) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(paid_date_raw)::timestamp::date
                WHEN TRIM(paid_date_raw) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(paid_date_raw) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
                WHEN TRIM(paid_date_raw) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(paid_date_raw) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
                WHEN TRIM(paid_date_raw) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(paid_date_raw) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
                WHEN TRIM(paid_date_raw) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(paid_date_raw) from '^[0-9]{8}'), 'YYYYMMDD')
                ELSE NULL
              END as paid_date,
              CASE
                WHEN NULLIF(TRIM(invoice_date_raw), '') IS NULL THEN NULL::date
                WHEN TRIM(invoice_date_raw) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}$' THEN to_date(TRIM(invoice_date_raw), 'MM/DD/YYYY')
                WHEN TRIM(invoice_date_raw) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(invoice_date_raw)::timestamp::date
                WHEN TRIM(invoice_date_raw) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(invoice_date_raw) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
                WHEN TRIM(invoice_date_raw) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(invoice_date_raw) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
                WHEN TRIM(invoice_date_raw) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(invoice_date_raw) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
                WHEN TRIM(invoice_date_raw) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(invoice_date_raw) from '^[0-9]{8}'), 'YYYYMMDD')
                ELSE NULL
              END as inv_date,
              CASE
                WHEN NULLIF(TRIM(due_date_raw::text), '') IS NULL THEN NULL::date
                WHEN TRIM(due_date_raw::text) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}$' THEN to_date(TRIM(due_date_raw::text), 'MM/DD/YYYY')
                WHEN TRIM(due_date_raw::text) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(due_date_raw::text)::timestamp::date
                WHEN TRIM(due_date_raw::text) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(due_date_raw::text) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
                WHEN TRIM(due_date_raw::text) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(due_date_raw::text) from '^[0-9]{8}'), 'YYYYMMDD')
                ELSE NULL
              END as due_date
          ) dt
          WHERE (${startDate}::date IS NULL OR dt.paid_date BETWEEN ${startDate}::date AND ${endDate}::date)
        ),
        computed AS (
          SELECT
            *,
            CASE WHEN paid_date IS NOT NULL AND due_date IS NOT NULL AND paid_date <= due_date THEN 1 ELSE 0 END as on_time,
            CASE WHEN paid_date IS NOT NULL AND inv_date IS NOT NULL THEN (paid_date - inv_date) ELSE NULL END as days_to_pay
          FROM parsed
        ),
        disc_cust AS (
          SELECT tenant_tag, cust_num, CASE WHEN COALESCE(SUM(disc_taken), 0) > 0 THEN 'Discounted Customer' ELSE 'Non-Discounted Customer' END as disc_flag
          FROM computed
          GROUP BY tenant_tag, cust_num
        ),
        tagged AS (
          SELECT c.*, d.disc_flag
          FROM computed c
          LEFT JOIN disc_cust d ON d.cust_num = c.cust_num AND d.tenant_tag = c.tenant_tag
        ),
        filtered AS (
          SELECT *
          FROM tagged
          WHERE (${discounted}::text IS NULL OR disc_flag = ${discounted})
            AND (${paidOnTime}::text IS NULL OR on_time = 1)
            AND (${period}::text IS NULL OR (
              paid_date IS NOT NULL AND (
                CASE WHEN LENGTH(${period}) = 4 THEN TO_CHAR(paid_date, 'YYYY') ELSE TO_CHAR(paid_date, 'YYYY-MM') END
              ) = ${period}
            ))
        ),
        kpis AS (
          SELECT
            COUNT(*)::numeric as invoices,
            COALESCE(SUM(amount), 0) as paid,
            COALESCE(SUM(disc_taken), 0) as discount,
            COALESCE(SUM(on_time), 0) as on_time,
            COALESCE(AVG(days_to_pay) FILTER (WHERE days_to_pay IS NOT NULL), 0) as dpo,
            COALESCE(SUM(days_to_pay) FILTER (WHERE days_to_pay IS NOT NULL), 0) as dpo_sum,
            COUNT(*) FILTER (WHERE days_to_pay IS NOT NULL) as dpo_n
          FROM filtered
        ),
        timeline AS (
          SELECT COALESCE(json_agg(x ORDER BY x.month, x.disc_flag), '[]'::json) as rows
          FROM (
            SELECT
              TO_CHAR(c.paid_date, 'YYYY-MM') as month,
              d.disc_flag,
              COUNT(*)::numeric as invoices,
              COALESCE(SUM(c.on_time), 0) as on_time
            FROM computed c
            LEFT JOIN disc_cust d ON d.cust_num = c.cust_num AND d.tenant_tag = c.tenant_tag
            WHERE c.paid_date IS NOT NULL
              AND (${discounted}::text IS NULL OR d.disc_flag = ${discounted})
            GROUP BY 1, 2
          ) x
        ),
        discounts AS (
          SELECT COALESCE(json_agg(x ORDER BY x.period), '[]'::json) as rows
          FROM (
            SELECT TO_CHAR(paid_date, 'YYYY') as period, COALESCE(SUM(disc_taken), 0) as discount
            FROM parsed
            WHERE paid_date IS NOT NULL
              AND (${startDate}::date IS NULL OR paid_date BETWEEN ${startDate}::date AND ${endDate}::date)
            GROUP BY 1
          ) x
        ),
        ranked AS (
          SELECT COALESCE(json_agg(x), '[]'::json) as rows
          FROM (
            SELECT
              tenant_tag,
              cust,
              name,
              invoices,
              pct
            FROM (
              SELECT
                tenant_tag,
                cust_num as cust,
                customer as name,
                COUNT(*)::numeric as invoices,
                CASE WHEN COUNT(*) > 0 THEN ROUND((SUM(CASE WHEN paid_date IS NOT NULL AND due_date IS NOT NULL AND paid_date <= due_date THEN 1 ELSE 0 END)::numeric / COUNT(*)) * 100, 2) ELSE 0 END as pct
              FROM parsed
              GROUP BY tenant_tag, cust_num, customer
              HAVING COUNT(*) >= 3
            ) r
            ORDER BY pct DESC, invoices DESC
            LIMIT 200
          ) x
        ),
        customers AS (
          SELECT COALESCE(json_agg(x), '[]'::json) as rows
          FROM (
            SELECT DISTINCT COALESCE(NULLIF(TRIM(customer), ''), 'Unknown') as label
            FROM parsed
            ORDER BY label
            LIMIT 400
          ) x
        )
        SELECT
          k.invoices,
          k.paid,
          k.discount,
          k.on_time,
          k.dpo,
          k.dpo_sum,
          k.dpo_n,
          t.rows as timeline,
          d.rows as discounts,
          r.rows as ranked,
          c.rows as customers
        FROM kpis k
        CROSS JOIN timeline t
        CROSS JOIN discounts d
        CROSS JOIN ranked r
        CROSS JOIN customers c
      `,
    sql`
        SELECT
          COALESCE(NULLIF(TRIM(category), ''), NULLIF(TRIM(misc_desc), ''), NULLIF(TRIM(adj_gl), ''), 'Unknown') as label,
          COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(adj_amt), ',', ''), ' ', ''), '')::numeric, 0)), 0) as value
        FROM (
          SELECT pay.category, pay.misc_desc, pay.adj_gl, pay.adj_amt, pay."date" as pay_date_raw
          FROM public.nte_accounting_payments_ar pay
          INNER JOIN unnest(${sm.tags}::text[], ${sm.restricted}::bool[], ${sm.codesCsv}::text[]) AS s(tag, r, c)
            ON TRIM(pay.tenant_id::text) = s.tag
          LEFT JOIN public.nte_invoice_h h ON h.tenant_id = pay.tenant_id AND h.invoice_num = pay.invoice_num
          WHERE 1=1
          AND TRIM(pay.tenant_id::text) = ANY(${tenantTags}::text[])
          AND (NOT s.r OR LOWER(TRIM(h.slsman)) = ANY(string_to_array(LOWER(s.c), ',')))
          AND COALESCE(NULLIF(REPLACE(REPLACE(TRIM(pay.adj_amt), ',', ''), ' ', ''), '')::numeric, 0) <> 0
            AND (${startDate}::date IS NULL OR (
              pay."date" LIKE ANY(${prefixLikes}::text[])
              OR pay."date" LIKE ANY(${containsLikes}::text[])
            ))
            AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
            AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(pay.branch), ''), NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
            AND (
              ${customer}::text IS NULL
              OR LOWER(COALESCE(NULLIF(TRIM(pay.cust_num), ''), NULLIF(TRIM(h.cust_num), ''), '')) = LOWER(${customer})
              OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(pay.cust_num), ''), 'Unknown')) = LOWER(${customer})
            )
            AND (${gl}::text IS NULL OR COALESCE(NULLIF(TRIM(pay.category), ''), NULLIF(TRIM(pay.misc_desc), ''), NULLIF(TRIM(pay.adj_gl), ''), 'Unknown') = ${gl})
        ) bounded
        CROSS JOIN LATERAL (
          SELECT CASE
            WHEN NULLIF(TRIM(pay_date_raw), '') IS NULL THEN NULL::date
            WHEN TRIM(pay_date_raw) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}$' THEN to_date(TRIM(pay_date_raw), 'MM/DD/YYYY')
            WHEN TRIM(pay_date_raw) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(pay_date_raw)::timestamp::date
            WHEN TRIM(pay_date_raw) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(pay_date_raw) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
            WHEN TRIM(pay_date_raw) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(pay_date_raw) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
            WHEN TRIM(pay_date_raw) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(pay_date_raw) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
            WHEN TRIM(pay_date_raw) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(pay_date_raw) from '^[0-9]{8}'), 'YYYYMMDD')
            ELSE NULL
          END as pay_date
        ) dt
        WHERE (${startDate}::date IS NULL OR dt.pay_date BETWEEN ${startDate}::date AND ${endDate}::date)
          AND (${period}::text IS NULL OR (
            dt.pay_date IS NOT NULL AND (
              CASE WHEN LENGTH(${period}) = 4 THEN TO_CHAR(dt.pay_date, 'YYYY') ELSE TO_CHAR(dt.pay_date, 'YYYY-MM') END
            ) = ${period}
          ))
        GROUP BY 1
        ORDER BY ABS(COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(adj_amt), ',', ''), ' ', ''), '')::numeric, 0)), 0)) DESC
        LIMIT 12
      `,
  ]);

  const pack = (paidRows[0] || {}) as Record<string, unknown>;
  const discounts = asRowArray(pack.discounts)
    .map(function (row: any) {
      return { period: String(row.period || ""), value: num(row.discount) };
    })
    .filter(function (row: { period: string }) {
      return row.period;
    });

  const adjustments = glRows
    .map(function (row: any) {
      return { label: String(row.label || "Unknown"), value: num(row.value) };
    })
    .filter(function (row: { value: number }) {
      return Math.abs(row.value) > 0;
    });

  const ranked = asRowArray(pack.ranked).map(function (row: any) {
    return {
      cust: String(row.cust || "Unknown"),
      name: String(row.name || row.cust || "Unknown"),
      invoices: num(row.invoices),
      pct: num(row.pct),
    };
  });

  return {
    tag: scope.primary.tag,
    kpis: kpiSliceFromRow(pack),
    timeline: asRowArray(pack.timeline).map(function (row: any) {
      return {
        month: String(row.month || ""),
        disc_flag: String(row.disc_flag || ""),
        invoices: num(row.invoices),
        on_time: num(row.on_time),
      };
    }),
    discounts: discounts,
    adjustments: adjustments,
    ranked: ranked,
    customers: labels(asRowArray(pack.customers), "label"),
    selectedCustomer: customer || "",
  };
}
