import { getSql } from "../../../lib/db";
import { labels, num, parseArQuery } from "../../../lib/arQuery";
import { requireApiTenantScope } from "../../../lib/tenant-scope";
import { demoJson } from "../../../lib/demo/session";
import { resolveDemoVendorFilter } from "../../../lib/demo/resolveIdentityFilter";
import { paidOnTimeTimeline } from "../../../lib/apPaidPresent";
import { restateApPaid } from "../../../lib/whatIf/ap";
import { scenarioFromRequest } from "../../../lib/whatIf/scenario";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const scope = scoped.scope;
    const tenantTags = scope.tenantTags;
    const companyTag = scope.primary.tag;
    const sql = getSql();
    const q = Object.assign({}, parseArQuery(request, "paid", null), { companyTag: companyTag });
    const startDate = q.startDate;
    const endDate = q.endDate;
    const vendor = await resolveDemoVendorFilter(q.vendor, companyTag);
    const payStatus = q.payStatus;
    const period = q.period;

    const [kpiRows, vendorRows, discountRows, monthRows, statusRows, vendorList] = await Promise.all([
      sql`
        WITH parsed AS (
          SELECT
            TRIM(pay.tenant_id::text) as tenant_tag,
            NULLIF(TRIM(pay.check_num), '') as check_num,
            COALESCE(NULLIF(TRIM(pay.bank), ''), '') as bank,
            COALESCE(NULLIF(TRIM(pay.vendor_num), ''), 'Unknown') as vendor_num,
            COALESCE(NULLIF(TRIM(pay.vname), ''), NULLIF(TRIM(pay.name2), ''), NULLIF(TRIM(pay.vendor_num), ''), 'Unknown') as vendor,
            COALESCE(NULLIF(REPLACE(REPLACE(TRIM(pay.payment_amount), ',', ''), ' ', ''), '')::numeric, 0) as check_amount,
            NULLIF(REPLACE(REPLACE(TRIM(pay.net_amt), ',', ''), ' ', ''), '')::numeric as net_amt,
            NULLIF(REPLACE(REPLACE(TRIM(pay.invoice_amount), ',', ''), ' ', ''), '')::numeric as invoice_amount,
            COALESCE(
              NULLIF(REPLACE(REPLACE(TRIM(pay.disc_amt), ',', ''), ' ', ''), '')::numeric,
              ip.disc_taken,
              0) as discount,
            ip.ap_cash as ap_cash,
            CASE
              WHEN NULLIF(TRIM(pay.check_date), '') IS NULL THEN NULL
              WHEN TRIM(pay.check_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(pay.check_date)::timestamp::date
              WHEN TRIM(pay.check_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(pay.check_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(pay.check_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(pay.check_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
              WHEN TRIM(pay.check_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(pay.check_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
              WHEN TRIM(pay.check_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(pay.check_date) from '^[0-9]{8}'), 'YYYYMMDD')
              ELSE NULL
            END as check_date,
            CASE
              WHEN NULLIF(TRIM(pay.invoice_date), '') IS NULL THEN NULL
              WHEN TRIM(pay.invoice_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(pay.invoice_date)::timestamp::date
              WHEN TRIM(pay.invoice_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(pay.invoice_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(pay.invoice_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(pay.invoice_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
              WHEN TRIM(pay.invoice_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(pay.invoice_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
              WHEN TRIM(pay.invoice_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(pay.invoice_date) from '^[0-9]{8}'), 'YYYYMMDD')
              ELSE NULL
            END as inv_date,
            CASE
              WHEN NULLIF(TRIM(pay.due_date), '') IS NULL THEN NULL
              WHEN TRIM(pay.due_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(pay.due_date)::timestamp::date
              WHEN TRIM(pay.due_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(pay.due_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(pay.due_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(pay.due_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
              WHEN TRIM(pay.due_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(pay.due_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
              WHEN TRIM(pay.due_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(pay.due_date) from '^[0-9]{8}'), 'YYYYMMDD')
              ELSE NULL
            END as due_date,
            NULLIF(TRIM(pay.status), '') as status_raw
          FROM public.nte_accounting_payments_ap pay
          LEFT JOIN (
            SELECT
              TRIM(ip.tenant_id::text) as tenant_tag,
              NULLIF(TRIM(ip.invoice_num), '') as invoice_num,
              MAX(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(ip.disc_taken), ',', ''), ' ', ''), '')::numeric, 0)) as disc_taken,
              MAX(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(ip.ap_cash), ',', ''), ' ', ''), '')::numeric, 0)) as ap_cash
            FROM public.nte_accounting_invoice_paid ip
            WHERE TRIM(ip.tenant_id::text) = ANY(${tenantTags}::text[])
            GROUP BY 1, 2
          ) ip ON ip.invoice_num = NULLIF(TRIM(pay.invoice_num), '') AND ip.tenant_tag = TRIM(pay.tenant_id::text)
          WHERE 1=1
        AND TRIM(pay.tenant_id::text) = ANY(${tenantTags}::text[])
        AND (${startDate}::date IS NULL OR (
            CASE
              WHEN NULLIF(TRIM(pay.check_date), '') IS NULL THEN NULL
              WHEN TRIM(pay.check_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(pay.check_date)::timestamp::date
              WHEN TRIM(pay.check_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(pay.check_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(pay.check_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(pay.check_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
              WHEN TRIM(pay.check_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(pay.check_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
              WHEN TRIM(pay.check_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(pay.check_date) from '^[0-9]{8}'), 'YYYYMMDD')
              ELSE NULL
            END
          ) BETWEEN ${startDate}::date AND ${endDate}::date)
            AND (
              ${vendor}::text IS NULL
              OR LOWER(COALESCE(NULLIF(TRIM(pay.vendor_num), ''), '')) = LOWER(${vendor})
              OR LOWER(COALESCE(NULLIF(TRIM(pay.vname), ''), NULLIF(TRIM(pay.name2), ''), NULLIF(TRIM(pay.vendor_num), ''), 'Unknown')) = LOWER(${vendor})
            )
        ),
        computed AS (
          SELECT
            *,
            CASE
              WHEN net_amt IS NOT NULL
               AND check_amount IS NOT NULL
               AND check_amount <> 0
               AND net_amt = check_amount
               AND invoice_amount IS NOT NULL
               AND invoice_amount <> check_amount
              THEN GREATEST(invoice_amount - COALESCE(discount, 0), 0)
              ELSE COALESCE(
                net_amt,
                CASE WHEN invoice_amount IS NOT NULL THEN GREATEST(invoice_amount - COALESCE(discount, 0), 0) END,
                ap_cash,
                0
              )
            END as applied,
            CASE
              WHEN LOWER(COALESCE(status_raw, '')) IN ('late', 'past due') THEN 'Late'
              WHEN LOWER(COALESCE(status_raw, '')) IN ('on time', 'ontime', 'paid on time') THEN 'On Time'
              WHEN check_date IS NOT NULL AND due_date IS NOT NULL AND check_date <= due_date THEN 'On Time'
              WHEN check_date IS NOT NULL AND due_date IS NOT NULL THEN 'Late'
              ELSE COALESCE(status_raw, 'Unknown')
            END as pay_status,
            CASE WHEN check_date IS NOT NULL AND inv_date IS NOT NULL THEN (check_date - inv_date) ELSE NULL END as days_to_pay
          FROM parsed
        ),
        filtered AS (
          SELECT *
          FROM computed
          WHERE (${payStatus}::text IS NULL OR pay_status = ${payStatus})
            AND (${period}::text IS NULL OR (
              check_date IS NOT NULL AND (
                CASE WHEN LENGTH(${period}) = 4 THEN TO_CHAR(check_date, 'YYYY') ELSE TO_CHAR(check_date, 'YYYY-MM') END
              ) = ${period}
            ))
        )
        SELECT
          COUNT(*)::numeric as payments,
          COALESCE((
            SELECT SUM(check_paid)
            FROM (
              SELECT COALESCE(NULLIF(MAX(check_amount), 0), SUM(applied)) as check_paid
              FROM filtered
              GROUP BY tenant_tag, COALESCE(check_num, ''), check_date, COALESCE(vendor_num, ''), COALESCE(bank, '')
            ) ap_checks
          ), 0) as paid,
          COALESCE(SUM(discount), 0) as discount,
          COALESCE(AVG(days_to_pay) FILTER (WHERE days_to_pay IS NOT NULL), 0) as dso
        FROM filtered
      `,
      sql`
        WITH parsed AS (
          SELECT
            TRIM(pay.tenant_id::text) as tenant_tag,
            NULLIF(TRIM(pay.check_num), '') as check_num,
            COALESCE(NULLIF(TRIM(pay.bank), ''), '') as bank,
            COALESCE(NULLIF(TRIM(pay.vendor_num), ''), 'Unknown') as vendor_num,
            COALESCE(NULLIF(TRIM(pay.vname), ''), NULLIF(TRIM(pay.name2), ''), NULLIF(TRIM(pay.vendor_num), ''), 'Unknown') as vendor,
            COALESCE(NULLIF(REPLACE(REPLACE(TRIM(pay.payment_amount), ',', ''), ' ', ''), '')::numeric, 0) as check_amount,
            NULLIF(REPLACE(REPLACE(TRIM(pay.net_amt), ',', ''), ' ', ''), '')::numeric as net_amt,
            NULLIF(REPLACE(REPLACE(TRIM(pay.invoice_amount), ',', ''), ' ', ''), '')::numeric as invoice_amount,
            COALESCE(NULLIF(REPLACE(REPLACE(TRIM(pay.disc_amt), ',', ''), ' ', ''), '')::numeric, 0) as discount,
            NULL::numeric as ap_cash,
            CASE
              WHEN NULLIF(TRIM(pay.check_date), '') IS NULL THEN NULL
              WHEN TRIM(pay.check_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(pay.check_date)::timestamp::date
              WHEN TRIM(pay.check_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(pay.check_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(pay.check_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(pay.check_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
              WHEN TRIM(pay.check_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(pay.check_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
              WHEN TRIM(pay.check_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(pay.check_date) from '^[0-9]{8}'), 'YYYYMMDD')
              ELSE NULL
            END as check_date,
            CASE
              WHEN NULLIF(TRIM(pay.due_date), '') IS NULL THEN NULL
              WHEN TRIM(pay.due_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(pay.due_date)::timestamp::date
              WHEN TRIM(pay.due_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(pay.due_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(pay.due_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(pay.due_date) from '^[0-9]{8}'), 'YYYYMMDD')
              ELSE NULL
            END as due_date,
            NULLIF(TRIM(pay.status), '') as status_raw
          FROM public.nte_accounting_payments_ap pay
          WHERE 1=1
        AND TRIM(pay.tenant_id::text) = ANY(${tenantTags}::text[])
        AND (${startDate}::date IS NULL OR (
            CASE
              WHEN NULLIF(TRIM(pay.check_date), '') IS NULL THEN NULL
              WHEN TRIM(pay.check_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(pay.check_date)::timestamp::date
              WHEN TRIM(pay.check_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(pay.check_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(pay.check_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(pay.check_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
              WHEN TRIM(pay.check_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(pay.check_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
              WHEN TRIM(pay.check_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(pay.check_date) from '^[0-9]{8}'), 'YYYYMMDD')
              ELSE NULL
            END
          ) BETWEEN ${startDate}::date AND ${endDate}::date)
            AND (
              ${vendor}::text IS NULL
              OR LOWER(COALESCE(NULLIF(TRIM(pay.vendor_num), ''), '')) = LOWER(${vendor})
              OR LOWER(COALESCE(NULLIF(TRIM(pay.vname), ''), NULLIF(TRIM(pay.name2), ''), NULLIF(TRIM(pay.vendor_num), ''), 'Unknown')) = LOWER(${vendor})
            )
        ),
        computed AS (
          SELECT
            *,
            CASE
              WHEN net_amt IS NOT NULL
               AND check_amount IS NOT NULL
               AND check_amount <> 0
               AND net_amt = check_amount
               AND invoice_amount IS NOT NULL
               AND invoice_amount <> check_amount
              THEN GREATEST(invoice_amount - COALESCE(discount, 0), 0)
              ELSE COALESCE(
                net_amt,
                CASE WHEN invoice_amount IS NOT NULL THEN GREATEST(invoice_amount - COALESCE(discount, 0), 0) END,
                ap_cash,
                0
              )
            END as applied,
            CASE
              WHEN LOWER(COALESCE(status_raw, '')) IN ('late', 'past due') THEN 'Late'
              WHEN LOWER(COALESCE(status_raw, '')) IN ('on time', 'ontime', 'paid on time') THEN 'On Time'
              WHEN check_date IS NOT NULL AND due_date IS NOT NULL AND check_date <= due_date THEN 'On Time'
              WHEN check_date IS NOT NULL AND due_date IS NOT NULL THEN 'Late'
              ELSE COALESCE(status_raw, 'Unknown')
            END as pay_status
          FROM parsed
        )
        SELECT tenant_tag, vendor, COALESCE(SUM(check_paid), 0) as paid, SUM(n)::numeric as n
        FROM (
          SELECT
            tenant_tag,
            vendor,
            COALESCE(NULLIF(MAX(check_amount), 0), SUM(applied)) as check_paid,
            COUNT(*)::numeric as n
          FROM computed
          WHERE (${payStatus}::text IS NULL OR pay_status = ${payStatus})
          GROUP BY tenant_tag, vendor, COALESCE(check_num, ''), check_date, COALESCE(vendor_num, ''), COALESCE(bank, '')
        ) ap_vendor_checks
        GROUP BY tenant_tag, vendor
        ORDER BY paid DESC
        LIMIT 12
      `,
      sql`
        WITH parsed AS (
          SELECT
            COALESCE(
              NULLIF(REPLACE(REPLACE(TRIM(pay.disc_amt), ',', ''), ' ', ''), '')::numeric,
              ip.disc_taken,
              0) as discount,
            CASE
              WHEN NULLIF(TRIM(pay.check_date), '') IS NULL THEN NULL
              WHEN TRIM(pay.check_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(pay.check_date)::timestamp::date
              WHEN TRIM(pay.check_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(pay.check_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(pay.check_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(pay.check_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
              WHEN TRIM(pay.check_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(pay.check_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
              WHEN TRIM(pay.check_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(pay.check_date) from '^[0-9]{8}'), 'YYYYMMDD')
              ELSE NULL
            END as check_date,
            CASE
              WHEN NULLIF(TRIM(pay.due_date), '') IS NULL THEN NULL
              WHEN TRIM(pay.due_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(pay.due_date)::timestamp::date
              WHEN TRIM(pay.due_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(pay.due_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(pay.due_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(pay.due_date) from '^[0-9]{8}'), 'YYYYMMDD')
              ELSE NULL
            END as due_date,
            NULLIF(TRIM(pay.status), '') as status_raw
          FROM public.nte_accounting_payments_ap pay
          LEFT JOIN (
            SELECT
              TRIM(ip.tenant_id::text) as tenant_tag,
              NULLIF(TRIM(ip.invoice_num), '') as invoice_num,
              MAX(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(ip.disc_taken), ',', ''), ' ', ''), '')::numeric, 0)) as disc_taken
            FROM public.nte_accounting_invoice_paid ip
            WHERE TRIM(ip.tenant_id::text) = ANY(${tenantTags}::text[])
            GROUP BY 1, 2
          ) ip ON ip.invoice_num = NULLIF(TRIM(pay.invoice_num), '') AND ip.tenant_tag = TRIM(pay.tenant_id::text)
          WHERE 1=1
        AND TRIM(pay.tenant_id::text) = ANY(${tenantTags}::text[])
        AND (
              ${vendor}::text IS NULL
              OR LOWER(COALESCE(NULLIF(TRIM(pay.vendor_num), ''), '')) = LOWER(${vendor})
              OR LOWER(COALESCE(NULLIF(TRIM(pay.vname), ''), NULLIF(TRIM(pay.name2), ''), NULLIF(TRIM(pay.vendor_num), ''), 'Unknown')) = LOWER(${vendor})
            )
        ),
        computed AS (
          SELECT
            *,
            CASE
              WHEN LOWER(COALESCE(status_raw, '')) IN ('late', 'past due') THEN 'Late'
              WHEN LOWER(COALESCE(status_raw, '')) IN ('on time', 'ontime', 'paid on time') THEN 'On Time'
              WHEN check_date IS NOT NULL AND due_date IS NOT NULL AND check_date <= due_date THEN 'On Time'
              WHEN check_date IS NOT NULL AND due_date IS NOT NULL THEN 'Late'
              ELSE COALESCE(status_raw, 'Unknown')
            END as pay_status
          FROM parsed
        )
        SELECT TO_CHAR(check_date, 'YYYY-MM') as period, COALESCE(SUM(discount), 0) as discount
        FROM computed
        WHERE check_date IS NOT NULL
          AND (${startDate}::date IS NULL OR check_date BETWEEN ${startDate}::date AND ${endDate}::date)
          AND (${payStatus}::text IS NULL OR pay_status = ${payStatus})
        GROUP BY 1
        ORDER BY 1
      `,
      sql`
        WITH parsed AS (
          SELECT
            CASE
              WHEN NULLIF(TRIM(pay.check_date), '') IS NULL THEN NULL
              WHEN TRIM(pay.check_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(pay.check_date)::timestamp::date
              WHEN TRIM(pay.check_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(pay.check_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(pay.check_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(pay.check_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
              WHEN TRIM(pay.check_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(pay.check_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
              WHEN TRIM(pay.check_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(pay.check_date) from '^[0-9]{8}'), 'YYYYMMDD')
              ELSE NULL
            END as check_date,
            CASE
              WHEN NULLIF(TRIM(pay.due_date), '') IS NULL THEN NULL
              WHEN TRIM(pay.due_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(pay.due_date)::timestamp::date
              WHEN TRIM(pay.due_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(pay.due_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(pay.due_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(pay.due_date) from '^[0-9]{8}'), 'YYYYMMDD')
              ELSE NULL
            END as due_date,
            NULLIF(TRIM(pay.status), '') as status_raw
          FROM public.nte_accounting_payments_ap pay
          WHERE 1=1
        AND TRIM(pay.tenant_id::text) = ANY(${tenantTags}::text[])
        AND (${startDate}::date IS NULL OR (
            CASE
              WHEN NULLIF(TRIM(pay.check_date), '') IS NULL THEN NULL
              WHEN TRIM(pay.check_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(pay.check_date)::timestamp::date
              WHEN TRIM(pay.check_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(pay.check_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(pay.check_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(pay.check_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
              WHEN TRIM(pay.check_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(pay.check_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
              WHEN TRIM(pay.check_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(pay.check_date) from '^[0-9]{8}'), 'YYYYMMDD')
              ELSE NULL
            END
          ) BETWEEN ${startDate}::date AND ${endDate}::date)
            AND (
              ${vendor}::text IS NULL
              OR LOWER(COALESCE(NULLIF(TRIM(pay.vendor_num), ''), '')) = LOWER(${vendor})
              OR LOWER(COALESCE(NULLIF(TRIM(pay.vname), ''), NULLIF(TRIM(pay.name2), ''), NULLIF(TRIM(pay.vendor_num), ''), 'Unknown')) = LOWER(${vendor})
            )
        ),
        computed AS (
          SELECT
            check_date,
            CASE
              WHEN LOWER(COALESCE(status_raw, '')) IN ('late', 'past due') THEN 'Late'
              WHEN LOWER(COALESCE(status_raw, '')) IN ('on time', 'ontime', 'paid on time') THEN 'On Time'
              WHEN check_date IS NOT NULL AND due_date IS NOT NULL AND check_date <= due_date THEN 'On Time'
              WHEN check_date IS NOT NULL AND due_date IS NOT NULL THEN 'Late'
              ELSE COALESCE(status_raw, 'Unknown')
            END as pay_status
          FROM parsed
          WHERE check_date IS NOT NULL
        )
        SELECT TO_CHAR(check_date, 'YYYY-MM') as month, pay_status, COUNT(*)::numeric as n
        FROM computed
        WHERE (${payStatus}::text IS NULL OR pay_status = ${payStatus})
        GROUP BY 1, 2
        ORDER BY 1
      `,
      sql`
        WITH parsed AS (
          SELECT
            CASE
              WHEN NULLIF(TRIM(pay.check_date), '') IS NULL THEN NULL
              WHEN TRIM(pay.check_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(pay.check_date)::timestamp::date
              WHEN TRIM(pay.check_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(pay.check_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(pay.check_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(pay.check_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
              WHEN TRIM(pay.check_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(pay.check_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
              WHEN TRIM(pay.check_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(pay.check_date) from '^[0-9]{8}'), 'YYYYMMDD')
              ELSE NULL
            END as check_date,
            CASE
              WHEN NULLIF(TRIM(pay.due_date), '') IS NULL THEN NULL
              WHEN TRIM(pay.due_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(pay.due_date)::timestamp::date
              WHEN TRIM(pay.due_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(pay.due_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(pay.due_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(pay.due_date) from '^[0-9]{8}'), 'YYYYMMDD')
              ELSE NULL
            END as due_date,
            NULLIF(TRIM(pay.status), '') as status_raw
          FROM public.nte_accounting_payments_ap pay
          WHERE 1=1
        AND TRIM(pay.tenant_id::text) = ANY(${tenantTags}::text[])
        AND (${startDate}::date IS NULL OR (
            CASE
              WHEN NULLIF(TRIM(pay.check_date), '') IS NULL THEN NULL
              WHEN TRIM(pay.check_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(pay.check_date)::timestamp::date
              WHEN TRIM(pay.check_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(pay.check_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(pay.check_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(pay.check_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
              WHEN TRIM(pay.check_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(pay.check_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
              WHEN TRIM(pay.check_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(pay.check_date) from '^[0-9]{8}'), 'YYYYMMDD')
              ELSE NULL
            END
          ) BETWEEN ${startDate}::date AND ${endDate}::date)
            AND (
              ${vendor}::text IS NULL
              OR LOWER(COALESCE(NULLIF(TRIM(pay.vendor_num), ''), '')) = LOWER(${vendor})
              OR LOWER(COALESCE(NULLIF(TRIM(pay.vname), ''), NULLIF(TRIM(pay.name2), ''), NULLIF(TRIM(pay.vendor_num), ''), 'Unknown')) = LOWER(${vendor})
            )
        )
        SELECT
          CASE
            WHEN LOWER(COALESCE(status_raw, '')) IN ('late', 'past due') THEN 'Late'
            WHEN LOWER(COALESCE(status_raw, '')) IN ('on time', 'ontime', 'paid on time') THEN 'On Time'
            WHEN check_date IS NOT NULL AND due_date IS NOT NULL AND check_date <= due_date THEN 'On Time'
            WHEN check_date IS NOT NULL AND due_date IS NOT NULL THEN 'Late'
            ELSE COALESCE(status_raw, 'Unknown')
          END as label,
          COUNT(*)::numeric as value
        FROM parsed
        GROUP BY 1
        ORDER BY value DESC
      `,
      sql`
        SELECT DISTINCT COALESCE(NULLIF(TRIM(pay.vname), ''), NULLIF(TRIM(pay.name2), ''), NULLIF(TRIM(pay.vendor_num), ''), 'Unknown') as label
        FROM public.nte_accounting_payments_ap pay
      WHERE 1=1
        AND TRIM(pay.tenant_id::text) = ANY(${tenantTags}::text[])
      ORDER BY label
        LIMIT 400
      `,
    ]);

    const k = kpiRows[0] || {};
    const vendors = vendorRows.map((row: any) => {
      const item: { name: string; total: number; count: number; tenant?: string } = {
        name: String(row.vendor || "Unknown"),
        total: num(row.paid),
        count: num(row.n),
      };
      if (scope.mode === "combined") item.tenant = String(row.tenant_tag || "");
      return item;
    });
    const paidTotal = vendors.reduce((sum: number, row: any) => sum + row.total, 0);

    const monthMap: Record<string, { late: number; onTime: number; total: number }> = {};
    for (let i = 0; i < monthRows.length; i++) {
      const row = monthRows[i];
      const month = String(row.month || "");
      if (!month) continue;
      if (!monthMap[month]) monthMap[month] = { late: 0, onTime: 0, total: 0 };
      const n = num(row.n);
      monthMap[month].total += n;
      if (String(row.pay_status || "") === "On Time") monthMap[month].onTime += n;
      else monthMap[month].late += n;
    }
    const timeline = paidOnTimeTimeline(monthMap);

    const statusOptions = [];
    for (let i = 0; i < statusRows.length; i++) {
      const label = String(statusRows[i].label || "").trim();
      if (label && statusOptions.indexOf(label) < 0) statusOptions.push(label);
    }

    const payload = {
      kpis: {
        payments: num(k.payments),
        paid: num(k.paid),
        discount: num(k.discount),
        dso: num(k.dso),
      },
      vendors: vendors.map((row) => ({
        ...row,
        pct: paidTotal > 0 ? (row.total / paidTotal) * 100 : 0,
      })),
      paidTotal: paidTotal,
      discounts: discountRows
        .map((row: any) => ({ period: String(row.period || ""), value: num(row.discount) }))
        .filter((row: any) => row.period),
      timeline: timeline,
      status: statusRows.map((row: any) => ({ label: String(row.label || "Unknown"), value: num(row.value) })),
      vendorOptions: labels(vendorList, "label"),
      statusOptions: statusOptions,
      selectedVendor: vendor || "",
    };
    const scenario = scenarioFromRequest(request);
    return demoJson(scenario ? restateApPaid(payload, scenario) : payload);
  } catch (e: any) {
    return internalErrorResponse(e, "ap/paid");
  }
}
