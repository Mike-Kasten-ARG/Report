import { NextResponse } from "next/server";
import { getSql } from "../../../lib/db";
import { labels, num, parseArQuery } from "../../../lib/arQuery";
import { querySalesmanScope, requireApiTenantScope } from "../../../lib/tenant-scope";
import { salesmanByTenantUnnest } from "../../../lib/tenantScopeQuery";
import { demoJson } from "../../../lib/demo/session";
import { resolveDemoArQuery } from "../../../lib/demo/resolveIdentityFilter";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const scope = scoped.scope;
    const tenantTags = scope.tenantTags;
    const sm = salesmanByTenantUnnest(scope);
    const salesmanScope = scope.mode === "combined" ? null : querySalesmanScope(scope);
    const companyTag = scope.primary.tag;
    const sql = getSql();
    const q = await resolveDemoArQuery(
      Object.assign({}, parseArQuery(request, "paid", salesmanScope), { companyTag: companyTag })
    );
    const startDate = q.startDate;
    const endDate = q.endDate;
    const salesman = q.salesman;
    const branch = q.branch;
    const customer = q.customer;
    const discounted = q.discounted;
    const paidOnTime = q.paidOnTime;
    const gl = q.gl;
    const period = q.period;

    const [kpiRows, timelineRows, discountRows, glRows, rankRows, customerRows] = await Promise.all([
      sql`
        WITH parsed AS (
          SELECT
            NULLIF(TRIM(p.invoice_num), '') as invoice_num,
            COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as customer,
            COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust_num,
            TRIM(p.tenant_id::text) as tenant_tag,
            COALESCE(NULLIF(REPLACE(REPLACE(TRIM(p.amount), ',', ''), ' ', ''), '')::numeric, 0) as amount,
            COALESCE(NULLIF(REPLACE(REPLACE(TRIM(p.ap_cash), ',', ''), ' ', ''), '')::numeric, 0) as ap_cash,
            COALESCE(NULLIF(REPLACE(REPLACE(TRIM(p.disc_taken), ',', ''), ' ', ''), '')::numeric, 0) as disc_taken,
            COALESCE(NULLIF(REPLACE(REPLACE(TRIM(p.adj_taken), ',', ''), ' ', ''), '')::numeric, 0) as adj_taken,
            CASE
              WHEN NULLIF(TRIM(p.invoice_date), '') IS NULL THEN NULL
              WHEN TRIM(p.invoice_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(p.invoice_date)::timestamp::date
              WHEN TRIM(p.invoice_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(p.invoice_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(p.invoice_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(p.invoice_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
              WHEN TRIM(p.invoice_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(p.invoice_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
              WHEN TRIM(p.invoice_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(p.invoice_date) from '^[0-9]{8}'), 'YYYYMMDD')
              ELSE NULL
            END as inv_date,
            CASE
              WHEN NULLIF(TRIM(p.paid_date), '') IS NULL THEN NULL
              WHEN TRIM(p.paid_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(p.paid_date)::timestamp::date
              WHEN TRIM(p.paid_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(p.paid_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
              WHEN TRIM(p.paid_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
              WHEN TRIM(p.paid_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{8}'), 'YYYYMMDD')
              ELSE NULL
            END as paid_date,
            CASE
              WHEN NULLIF(TRIM(h.due_date::text), '') IS NULL THEN NULL
              WHEN TRIM(h.due_date::text) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h.due_date::text)::timestamp::date
              WHEN TRIM(h.due_date::text) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(h.due_date::text) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(h.due_date::text) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(h.due_date::text) from '^[0-9]{8}'), 'YYYYMMDD')
              ELSE NULL
            END as due_date
          FROM public.nte_accounting_invoice_paid p
          LEFT JOIN public.nte_invoice_h h ON NULLIF(TRIM(h.invoice_num), '') = NULLIF(TRIM(p.invoice_num), '') AND TRIM(h.tenant_id::text) = TRIM(p.tenant_id::text) AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
          WHERE 1=1
        AND TRIM(p.tenant_id::text) = ANY(${tenantTags}::text[])
        AND (${startDate}::date IS NULL OR (
            CASE
              WHEN NULLIF(TRIM(p.paid_date), '') IS NULL THEN NULL
              WHEN TRIM(p.paid_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(p.paid_date)::timestamp::date
              WHEN TRIM(p.paid_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(p.paid_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
              WHEN TRIM(p.paid_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
              WHEN TRIM(p.paid_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{8}'), 'YYYYMMDD')
              ELSE NULL
            END
          ) BETWEEN ${startDate}::date AND ${endDate}::date)
            AND EXISTS (
              SELECT 1 FROM unnest(${sm.tags}::text[], ${sm.restricted}::bool[], ${sm.codesCsv}::text[]) AS s(tag, r, c)
              WHERE TRIM(p.tenant_id::text) = s.tag
                AND (NOT s.r OR LOWER(TRIM(h.slsman)) = ANY(string_to_array(LOWER(s.c), ',')))
            )
            AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
            AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
            AND (
              ${customer}::text IS NULL
              OR LOWER(COALESCE(NULLIF(TRIM(h.cust_num), ''), '')) = LOWER(${customer})
              OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${customer})
            )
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
        )
        SELECT
          COUNT(*)::numeric as invoices,
          COALESCE(SUM(amount), 0) as paid,
          COALESCE(SUM(disc_taken), 0) as discount,
          COALESCE(SUM(on_time), 0) as on_time,
          COALESCE(AVG(days_to_pay) FILTER (WHERE days_to_pay IS NOT NULL), 0) as dpo
        FROM filtered
      `,
      sql`
        WITH parsed AS (
          SELECT
            COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust_num,
            TRIM(p.tenant_id::text) as tenant_tag,
            COALESCE(NULLIF(REPLACE(REPLACE(TRIM(p.disc_taken), ',', ''), ' ', ''), '')::numeric, 0) as disc_taken,
            CASE
              WHEN NULLIF(TRIM(p.paid_date), '') IS NULL THEN NULL
              WHEN TRIM(p.paid_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(p.paid_date)::timestamp::date
              WHEN TRIM(p.paid_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(p.paid_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
              WHEN TRIM(p.paid_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
              WHEN TRIM(p.paid_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{8}'), 'YYYYMMDD')
              ELSE NULL
            END as paid_date,
            CASE
              WHEN NULLIF(TRIM(h.due_date::text), '') IS NULL THEN NULL
              WHEN TRIM(h.due_date::text) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h.due_date::text)::timestamp::date
              WHEN TRIM(h.due_date::text) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(h.due_date::text) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              ELSE NULL
            END as due_date
          FROM public.nte_accounting_invoice_paid p
          LEFT JOIN public.nte_invoice_h h ON NULLIF(TRIM(h.invoice_num), '') = NULLIF(TRIM(p.invoice_num), '') AND TRIM(h.tenant_id::text) = TRIM(p.tenant_id::text) AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
          WHERE 1=1
        AND TRIM(p.tenant_id::text) = ANY(${tenantTags}::text[])
        AND (${startDate}::date IS NULL OR (
            CASE
              WHEN NULLIF(TRIM(p.paid_date), '') IS NULL THEN NULL
              WHEN TRIM(p.paid_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(p.paid_date)::timestamp::date
              WHEN TRIM(p.paid_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(p.paid_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
              WHEN TRIM(p.paid_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
              WHEN TRIM(p.paid_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{8}'), 'YYYYMMDD')
              ELSE NULL
            END
          ) BETWEEN ${startDate}::date AND ${endDate}::date)
            AND EXISTS (
              SELECT 1 FROM unnest(${sm.tags}::text[], ${sm.restricted}::bool[], ${sm.codesCsv}::text[]) AS s(tag, r, c)
              WHERE TRIM(p.tenant_id::text) = s.tag
                AND (NOT s.r OR LOWER(TRIM(h.slsman)) = ANY(string_to_array(LOWER(s.c), ',')))
            )
            AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
            AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
            AND (
              ${customer}::text IS NULL
              OR LOWER(COALESCE(NULLIF(TRIM(h.cust_num), ''), '')) = LOWER(${customer})
              OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${customer})
            )
        ),
        computed AS (
          SELECT
            *,
            CASE WHEN paid_date IS NOT NULL AND due_date IS NOT NULL AND paid_date <= due_date THEN 1 ELSE 0 END as on_time
          FROM parsed
          WHERE paid_date IS NOT NULL
        ),
        disc_cust AS (
          SELECT tenant_tag, cust_num, CASE WHEN COALESCE(SUM(disc_taken), 0) > 0 THEN 'Discounted Customer' ELSE 'Non-Discounted Customer' END as disc_flag
          FROM computed
          GROUP BY tenant_tag, cust_num
        )
        SELECT
          TO_CHAR(c.paid_date, 'YYYY-MM') as month,
          d.disc_flag,
          COUNT(*)::numeric as invoices,
          COALESCE(SUM(c.on_time), 0) as on_time
        FROM computed c
        LEFT JOIN disc_cust d ON d.cust_num = c.cust_num AND d.tenant_tag = c.tenant_tag
        WHERE (${discounted}::text IS NULL OR d.disc_flag = ${discounted})
        GROUP BY 1, 2
        ORDER BY 1
      `,
      sql`
        WITH parsed AS (
          SELECT
            COALESCE(NULLIF(REPLACE(REPLACE(TRIM(p.disc_taken), ',', ''), ' ', ''), '')::numeric, 0) as disc_taken,
            CASE
              WHEN NULLIF(TRIM(p.paid_date), '') IS NULL THEN NULL
              WHEN TRIM(p.paid_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(p.paid_date)::timestamp::date
              WHEN TRIM(p.paid_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(p.paid_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
              WHEN TRIM(p.paid_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
              WHEN TRIM(p.paid_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{8}'), 'YYYYMMDD')
              ELSE NULL
            END as paid_date
          FROM public.nte_accounting_invoice_paid p
          LEFT JOIN public.nte_invoice_h h ON NULLIF(TRIM(h.invoice_num), '') = NULLIF(TRIM(p.invoice_num), '') AND TRIM(h.tenant_id::text) = TRIM(p.tenant_id::text) AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
          WHERE 1=1
        AND TRIM(p.tenant_id::text) = ANY(${tenantTags}::text[])
        AND EXISTS (
          SELECT 1 FROM unnest(${sm.tags}::text[], ${sm.restricted}::bool[], ${sm.codesCsv}::text[]) AS s(tag, r, c)
          WHERE TRIM(p.tenant_id::text) = s.tag
            AND (NOT s.r OR LOWER(TRIM(h.slsman)) = ANY(string_to_array(LOWER(s.c), ',')))
        )
        AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
            AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
            AND (
              ${customer}::text IS NULL
              OR LOWER(COALESCE(NULLIF(TRIM(h.cust_num), ''), '')) = LOWER(${customer})
              OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${customer})
            )
        )
        SELECT TO_CHAR(paid_date, 'YYYY') as period, COALESCE(SUM(disc_taken), 0) as discount
        FROM parsed
        WHERE paid_date IS NOT NULL
          AND (${startDate}::date IS NULL OR paid_date BETWEEN ${startDate}::date AND ${endDate}::date)
        GROUP BY 1
        ORDER BY 1
      `,
      sql`
        SELECT
          COALESCE(NULLIF(TRIM(pay.category), ''), NULLIF(TRIM(pay.misc_desc), ''), NULLIF(TRIM(pay.adj_gl), ''), 'Unknown') as label,
          COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(pay.adj_amt), ',', ''), ' ', ''), '')::numeric, 0)), 0) as value
        FROM public.nte_accounting_payments_ar pay
        LEFT JOIN public.nte_invoice_h h ON NULLIF(TRIM(h.invoice_num), '') = NULLIF(TRIM(pay.invoice_num), '') AND TRIM(h.tenant_id::text) = TRIM(pay.tenant_id::text) AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
        WHERE 1=1
        AND TRIM(pay.tenant_id::text) = ANY(${tenantTags}::text[])
        AND EXISTS (
          SELECT 1 FROM unnest(${sm.tags}::text[], ${sm.restricted}::bool[], ${sm.codesCsv}::text[]) AS s(tag, r, c)
          WHERE TRIM(pay.tenant_id::text) = s.tag
            AND (NOT s.r OR LOWER(TRIM(h.slsman)) = ANY(string_to_array(LOWER(s.c), ',')))
        )
        AND COALESCE(NULLIF(REPLACE(REPLACE(TRIM(pay.adj_amt), ',', ''), ' ', ''), '')::numeric, 0) <> 0
          AND (${startDate}::date IS NULL OR (
            CASE
              WHEN NULLIF(TRIM(pay."date"), '') IS NULL THEN NULL
              WHEN TRIM(pay."date") ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(pay."date")::timestamp::date
              WHEN TRIM(pay."date") ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(pay."date") from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(pay."date") ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(pay."date") from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
              WHEN TRIM(pay."date") ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(pay."date") from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
              WHEN TRIM(pay."date") ~ '^[0-9]{8}' THEN to_date(substring(TRIM(pay."date") from '^[0-9]{8}'), 'YYYYMMDD')
              ELSE NULL
            END
          ) BETWEEN ${startDate}::date AND ${endDate}::date)
          AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
          AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(pay.branch), ''), NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
          AND (
            ${customer}::text IS NULL
            OR LOWER(COALESCE(NULLIF(TRIM(pay.cust_num), ''), NULLIF(TRIM(h.cust_num), ''), '')) = LOWER(${customer})
            OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(pay.cust_num), ''), 'Unknown')) = LOWER(${customer})
          )
          AND (${gl}::text IS NULL OR COALESCE(NULLIF(TRIM(pay.category), ''), NULLIF(TRIM(pay.misc_desc), ''), NULLIF(TRIM(pay.adj_gl), ''), 'Unknown') = ${gl})
        GROUP BY 1
        ORDER BY ABS(COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(pay.adj_amt), ',', ''), ' ', ''), '')::numeric, 0)), 0)) DESC
        LIMIT 12
      `,
      sql`
        WITH parsed AS (
          SELECT
            TRIM(p.tenant_id::text) as tenant_tag,
            COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust,
            COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as name,
            CASE
              WHEN NULLIF(TRIM(p.paid_date), '') IS NULL THEN NULL
              WHEN TRIM(p.paid_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(p.paid_date)::timestamp::date
              WHEN TRIM(p.paid_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(p.paid_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
              WHEN TRIM(p.paid_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
              WHEN TRIM(p.paid_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{8}'), 'YYYYMMDD')
              ELSE NULL
            END as paid_date,
            CASE
              WHEN NULLIF(TRIM(h.due_date::text), '') IS NULL THEN NULL
              WHEN TRIM(h.due_date::text) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h.due_date::text)::timestamp::date
              WHEN TRIM(h.due_date::text) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(h.due_date::text) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              ELSE NULL
            END as due_date
          FROM public.nte_accounting_invoice_paid p
          LEFT JOIN public.nte_invoice_h h ON NULLIF(TRIM(h.invoice_num), '') = NULLIF(TRIM(p.invoice_num), '') AND TRIM(h.tenant_id::text) = TRIM(p.tenant_id::text) AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
          WHERE 1=1
        AND TRIM(p.tenant_id::text) = ANY(${tenantTags}::text[])
        AND (${startDate}::date IS NULL OR (
            CASE
              WHEN NULLIF(TRIM(p.paid_date), '') IS NULL THEN NULL
              WHEN TRIM(p.paid_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(p.paid_date)::timestamp::date
              WHEN TRIM(p.paid_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(p.paid_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
              WHEN TRIM(p.paid_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
              WHEN TRIM(p.paid_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(p.paid_date) from '^[0-9]{8}'), 'YYYYMMDD')
              ELSE NULL
            END
          ) BETWEEN ${startDate}::date AND ${endDate}::date)
            AND EXISTS (
              SELECT 1 FROM unnest(${sm.tags}::text[], ${sm.restricted}::bool[], ${sm.codesCsv}::text[]) AS s(tag, r, c)
              WHERE TRIM(p.tenant_id::text) = s.tag
                AND (NOT s.r OR LOWER(TRIM(h.slsman)) = ANY(string_to_array(LOWER(s.c), ',')))
            )
            AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
            AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
            AND (
              ${customer}::text IS NULL
              OR LOWER(COALESCE(NULLIF(TRIM(h.cust_num), ''), '')) = LOWER(${customer})
              OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${customer})
            )
        )
        SELECT
          tenant_tag,
          cust,
          name,
          COUNT(*)::numeric as invoices,
          CASE WHEN COUNT(*) > 0 THEN ROUND((SUM(CASE WHEN paid_date IS NOT NULL AND due_date IS NOT NULL AND paid_date <= due_date THEN 1 ELSE 0 END)::numeric / COUNT(*)) * 100, 2) ELSE 0 END as pct
        FROM parsed
        GROUP BY tenant_tag, cust, name
        HAVING COUNT(*) >= 3
        ORDER BY pct DESC, invoices DESC
        LIMIT 200
      `,
      sql`
        SELECT DISTINCT COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as label
        FROM public.nte_accounting_invoice_paid p
        LEFT JOIN public.nte_invoice_h h ON NULLIF(TRIM(h.invoice_num), '') = NULLIF(TRIM(p.invoice_num), '') AND TRIM(h.tenant_id::text) = TRIM(p.tenant_id::text) AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
      WHERE 1=1
        AND TRIM(p.tenant_id::text) = ANY(${tenantTags}::text[])
        AND EXISTS (
          SELECT 1 FROM unnest(${sm.tags}::text[], ${sm.restricted}::bool[], ${sm.codesCsv}::text[]) AS s(tag, r, c)
          WHERE TRIM(p.tenant_id::text) = s.tag
            AND (NOT s.r OR LOWER(TRIM(h.slsman)) = ANY(string_to_array(LOWER(s.c), ',')))
        )
      ORDER BY label
        LIMIT 400
      `,
    ]);

    const k = kpiRows[0] || {};
    const invoices = num(k.invoices);
    const onTime = num(k.on_time);

    const monthMap: Record<string, { discounted: number; nonDiscounted: number }> = {};
    for (let i = 0; i < timelineRows.length; i++) {
      const row = timelineRows[i];
      const month = String(row.month || "");
      if (!month) continue;
      if (!monthMap[month]) monthMap[month] = { discounted: 0, nonDiscounted: 0 };
      const invoicesN = num(row.invoices);
      const pct = invoicesN ? (num(row.on_time) / invoicesN) * 100 : 0;
      if (String(row.disc_flag || "") === "Discounted Customer") monthMap[month].discounted = pct;
      else monthMap[month].nonDiscounted = pct;
    }
    const timeline = Object.keys(monthMap)
      .sort()
      .map((month) => ({
        month: month,
        discounted: monthMap[month].discounted,
        nonDiscounted: monthMap[month].nonDiscounted,
      }));

    const discounts = discountRows
      .map((row: any) => ({ period: String(row.period || ""), value: num(row.discount) }))
      .filter((row: any) => row.period);

    const adjustments = glRows
      .map((row: any) => ({ label: String(row.label || "Unknown"), value: Math.abs(num(row.value)) }))
      .filter((row: any) => row.value > 0);

    const ranked = rankRows.map((row: any) => {
      const base = {
        cust: String(row.cust || "Unknown"),
        name: String(row.name || row.cust || "Unknown"),
        invoices: num(row.invoices),
        pct: num(row.pct),
      };
      if (scope.mode === "combined") {
        return Object.assign(base, { tenant: String(row.tenant_tag || "") });
      }
      return base;
    });
    const byPct = ranked.slice().sort((a, b) => b.pct - a.pct);

    return demoJson({
      kpis: {
        invoices: invoices,
        paid: num(k.paid),
        onTimePct: invoices ? (onTime / invoices) * 100 : 0,
        discount: num(k.discount),
        dpo: num(k.dpo),
      },
      timeline: timeline,
      discounts: discounts,
      adjustments: adjustments,
      topOnTime: byPct.slice(0, 5),
      bottomOnTime: byPct.slice(-5).reverse(),
      customers: labels(customerRows, "label"),
      selectedCustomer: customer || "",
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
