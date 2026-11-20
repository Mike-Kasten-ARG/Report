import { getSql } from "./db";
import { DRILLDOWN_METRICS, EXPORT_ROW_MAX, emptyToNull } from "./drilldown";
import { num, parseArQuery } from "./arQuery";
import { displayFilterLabel } from "./demo/incomingFilterLabel";
import { resolveDemoArQuery } from "./demo/resolveIdentityFilter";
import type { TenantScope } from "./tenant-scope";
import { attachDrillTenant, withTenantColumn } from "./tenantScopeQuery";
import { requireScopeForRequest } from "./tenantScopeRequest";

function metricTitle(metric: string) {
  return DRILLDOWN_METRICS[metric as keyof typeof DRILLDOWN_METRICS] || "Raw data";
}

export async function loadApDrilldown(
  request: Request,
  dash: "ap-open" | "ap-paid",
  options?: {
    allRows?: boolean;
    salesmanScope?: import("./auth/salesmanFilter").SalesmanScope | null;
    scope?: TenantScope;
  }
) {
  const scope = await requireScopeForRequest(request, options && options.scope);
  const tenantTags = scope.tenantTags;
  const companyTag = scope.primary.tag;
  const sql = getSql();
  const kind = dash === "ap-paid" ? "paid" : "open";
  const parsed = Object.assign({}, parseArQuery(request, kind, null), {
    companyTag: companyTag,
  });
  const incomingVendor = parsed.vendor;
  const q = await resolveDemoArQuery(parsed);
  const { searchParams } = new URL(request.url);
  const metric = emptyToNull(searchParams.get("metric")) || (dash === "ap-paid" ? "apPaid" : "apOpen");
  const startDate = q.startDate;
  const endDate = q.endDate;
  const branch = q.branch;
  const vendor = q.vendor;
  const ageFilter = q.age;
  const dueFilter = q.dueBucket;
  const termsFilter = q.terms;
  const overdueFilter =
    metric === "apOverdue" || metric === "apOverdueAmt" || metric === "apOverduePct" ? "1" : q.overdue;
  const payStatus = q.payStatus;
  const period = q.period;
  const invoice = q.invoice;
  const discOnly = metric === "apDiscount" || metric === "apDisc" ? "1" : null;
  const rawPage = parseInt(searchParams.get("page") || "0", 10);
  const page = options?.allRows ? 0 : Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 0;
  const pageSize = options?.allRows ? EXPORT_ROW_MAX : Math.max(1, Math.min(50, 100));
  const offset = page * pageSize;

  const filters: string[] = [];
  if (startDate) filters.push(`${startDate} to ${endDate}`);
  if (branch) filters.push(`Branch: ${branch}`);
  if (vendor) filters.push(`Vendor: ${displayFilterLabel(incomingVendor, vendor)}`);
  if (ageFilter) filters.push(`Days open: ${ageFilter}`);
  if (dueFilter) filters.push(`Due bucket: ${dueFilter}`);
  if (termsFilter) filters.push(`Terms: ${termsFilter}`);
  if (overdueFilter) filters.push("Overdue");
  if (payStatus) filters.push(`Status: ${payStatus}`);
  if (period) filters.push(`Period: ${period}`);
  if (invoice) filters.push(`Invoice: ${invoice}`);
  if (discOnly) filters.push("With discount");

  if (dash === "ap-open") {
    const rows = await sql`
      WITH parsed AS (
        SELECT
          NULLIF(TRIM(ap.invoice_num), '') as invoice_num,
          TRIM(ap.tenant_id::text) as tenant_tag,
          COALESCE(NULLIF(TRIM(ap.name), ''), NULLIF(TRIM(ap.vendor_num), ''), 'Unknown') as vendor,
          COALESCE(NULLIF(TRIM(ap.vendor_num), ''), 'Unknown') as vendor_num,
          COALESCE(NULLIF(TRIM(ap.branch), ''), 'Unknown') as branch,
          COALESCE(NULLIF(TRIM(ap.terms), ''), 'Unknown') as terms,
          COALESCE(NULLIF(TRIM(ap.po_ref), ''), '') as po_ref,
          COALESCE(NULLIF(TRIM(ap.inv_status), ''), '') as inv_status,
          COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ap.total_amount), '[,[:space:]]', '', 'g'), '')::numeric, 0) as total_amount,
          COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ap.balance), '[,[:space:]]', '', 'g'), '')::numeric, 0) as balance,
          COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ap.disc_amt), '[,[:space:]]', '', 'g'), '')::numeric, 0) as disc_amt,
          CASE
            WHEN NULLIF(TRIM(ap.invoice_date), '') IS NULL THEN NULL
            WHEN TRIM(ap.invoice_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(ap.invoice_date)::timestamp::date
            WHEN TRIM(ap.invoice_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(ap.invoice_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
            WHEN TRIM(ap.invoice_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(ap.invoice_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
            WHEN TRIM(ap.invoice_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(ap.invoice_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
            WHEN TRIM(ap.invoice_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(ap.invoice_date) from '^[0-9]{8}'), 'YYYYMMDD')
            ELSE NULL
          END as inv_date,
          CASE
            WHEN NULLIF(TRIM(ap.due_date), '') IS NULL THEN NULL
            WHEN TRIM(ap.due_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(ap.due_date)::timestamp::date
            WHEN TRIM(ap.due_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(ap.due_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
            WHEN TRIM(ap.due_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(ap.due_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
            WHEN TRIM(ap.due_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(ap.due_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
            WHEN TRIM(ap.due_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(ap.due_date) from '^[0-9]{8}'), 'YYYYMMDD')
            ELSE NULL
          END as due_date
        FROM public.nte_accounting_open_ap ap
        WHERE 1=1
        AND TRIM(ap.tenant_id::text) = ANY(${tenantTags}::text[])
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(ap.branch), ''), 'Unknown') = ${branch})
          AND (
            ${vendor}::text IS NULL
            OR LOWER(COALESCE(NULLIF(TRIM(ap.vendor_num), ''), '')) = LOWER(${vendor})
            OR LOWER(COALESCE(NULLIF(TRIM(ap.name), ''), NULLIF(TRIM(ap.vendor_num), ''), 'Unknown')) = LOWER(${vendor})
          )
          AND (${invoice}::text IS NULL OR NULLIF(TRIM(ap.invoice_num), '') = ${invoice})
      ),
      computed AS (
        SELECT
          *,
          GREATEST(0, (now() AT TIME ZONE 'America/New_York')::date - inv_date) as age_days,
          CASE
            WHEN inv_date IS NULL THEN 'Unknown'
            WHEN GREATEST(0, (now() AT TIME ZONE 'America/New_York')::date - inv_date) <= 30 THEN '0-30'
            WHEN GREATEST(0, (now() AT TIME ZONE 'America/New_York')::date - inv_date) <= 60 THEN '31-60'
            WHEN GREATEST(0, (now() AT TIME ZONE 'America/New_York')::date - inv_date) <= 90 THEN '61-90'
            WHEN GREATEST(0, (now() AT TIME ZONE 'America/New_York')::date - inv_date) <= 150 THEN '91-150'
            ELSE '150+'
          END as age_bucket,
          CASE
            WHEN due_date IS NULL THEN 'Unknown'
            WHEN due_date >= (now() AT TIME ZONE 'America/New_York')::date THEN 'Current'
            WHEN ((now() AT TIME ZONE 'America/New_York')::date - due_date) <= 30 THEN '1-30'
            WHEN ((now() AT TIME ZONE 'America/New_York')::date - due_date) <= 60 THEN '31-60'
            WHEN ((now() AT TIME ZONE 'America/New_York')::date - due_date) <= 90 THEN '61-90'
            WHEN ((now() AT TIME ZONE 'America/New_York')::date - due_date) <= 150 THEN '91-150'
            ELSE '150+'
          END as due_bucket,
          CASE WHEN due_date IS NOT NULL AND due_date < (now() AT TIME ZONE 'America/New_York')::date THEN 1 ELSE 0 END as is_overdue
        FROM parsed
        WHERE (${startDate}::date IS NULL OR inv_date BETWEEN ${startDate}::date AND ${endDate}::date)
      ),
      filtered AS (
        SELECT *
        FROM computed
        WHERE (
            ${ageFilter}::text IS NULL
            OR (${ageFilter} = '60+' AND age_days > 60)
            OR age_bucket = ${ageFilter}
          )
          AND (${dueFilter}::text IS NULL OR due_bucket = ${dueFilter})
          AND (${termsFilter}::text IS NULL OR terms = ${termsFilter})
          AND (${overdueFilter}::text IS NULL OR is_overdue = 1)
          AND (${discOnly}::text IS NULL OR disc_amt > 0)
          AND (${period}::text IS NULL OR (
            inv_date IS NOT NULL AND (
              CASE WHEN LENGTH(${period}) = 4 THEN TO_CHAR(inv_date, 'YYYY') ELSE TO_CHAR(inv_date, 'YYYY-MM') END
            ) = ${period}
          ))
      )
      SELECT
        invoice_num,
        inv_date,
        due_date,
        vendor_num,
        vendor,
        branch,
        terms,
        po_ref,
        age_bucket,
        due_bucket,
        CASE WHEN is_overdue = 1 THEN 'Overdue' ELSE 'Current' END as status,
        total_amount,
        balance,
        disc_amt,
        COUNT(*) OVER() as total_rows,
        COALESCE(SUM(balance) OVER(), 0) as total_balance,
        COALESCE(SUM(disc_amt) OVER(), 0) as total_disc
      FROM filtered
      ORDER BY due_date ASC NULLS LAST, invoice_num
      LIMIT ${pageSize} OFFSET ${offset}
    `;

    const first = rows[0] || {};
    return {
      title: metricTitle(metric),
      subtitle: filters.length ? filters.join(" · ") : "Open AP invoices",
      grain: "invoices",
      dash,
      amountLabel: "Balance Due",
      gpLabel: "Open Discount $",
      totals: { rows: num(first.total_rows), revenue: num(first.total_balance), gp: num(first.total_disc) },
      columns: withTenantColumn(scope, [
        { key: "invoiceNum", label: "Invoice #" },
        { key: "invDate", label: "Invoice Date", format: "date" },
        { key: "dueDate", label: "Due Date", format: "date" },
        { key: "vendorNum", label: "Vendor #" },
        { key: "vendor", label: "Vendor" },
        { key: "branch", label: "Branch" },
        { key: "terms", label: "Terms" },
        { key: "poRef", label: "PO Ref" },
        { key: "age", label: "Days Open" },
        { key: "dueBucket", label: "Due Bucket" },
        { key: "status", label: "Status" },
        { key: "totalAmount", label: "Total Amount", format: "money" },
        { key: "balance", label: "Balance", format: "money" },
        { key: "discAmt", label: "Discount", format: "money" },
      ]),
      rows: rows.map((r: any) =>
        attachDrillTenant(
          scope,
          {
            invoiceNum: r.invoice_num,
            invDate: r.inv_date,
            dueDate: r.due_date,
            vendorNum: r.vendor_num,
            vendor: r.vendor,
            branch: r.branch,
            terms: r.terms,
            poRef: r.po_ref,
            age: r.age_bucket,
            dueBucket: r.due_bucket,
            status: r.status,
            totalAmount: num(r.total_amount),
            balance: num(r.balance),
            discAmt: num(r.disc_amt),
          },
          String(r.tenant_tag || "")
        )
      ),
      page,
      pageSize,
      totalRows: num(first.total_rows),
    };
  }

  const rows = await sql`
    WITH parsed AS (
      SELECT
        TRIM(pay.tenant_id::text) as tenant_tag,
        NULLIF(TRIM(pay.invoice_num), '') as invoice_num,
        NULLIF(TRIM(pay.check_num), '') as check_num,
        COALESCE(NULLIF(TRIM(pay.vname), ''), NULLIF(TRIM(pay.name2), ''), NULLIF(TRIM(pay.vendor_num), ''), 'Unknown') as vendor,
        COALESCE(NULLIF(TRIM(pay.vendor_num), ''), 'Unknown') as vendor_num,
        COALESCE(NULLIF(TRIM(pay.bank), ''), '') as bank,
        COALESCE(NULLIF(REGEXP_REPLACE(TRIM(pay.payment_amount), '[,[:space:]]', '', 'g'), '')::numeric, 0) as check_amount,
        NULLIF(REGEXP_REPLACE(TRIM(pay.net_amt), '[,[:space:]]', '', 'g'), '')::numeric as net_amt,
        NULLIF(REGEXP_REPLACE(TRIM(pay.invoice_amount), '[,[:space:]]', '', 'g'), '')::numeric as invoice_amount,
        COALESCE(
          NULLIF(REGEXP_REPLACE(TRIM(pay.disc_amt), '[,[:space:]]', '', 'g'), '')::numeric,
          ip.disc_taken,
          0) as discount,
        ip.ap_cash as ap_cash,
        NULLIF(TRIM(pay.status), '') as status_raw,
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
        END as due_date
      FROM public.nte_accounting_payments_ap pay
      LEFT JOIN (
        SELECT
          TRIM(ip.tenant_id::text) as tenant_tag,
          NULLIF(TRIM(ip.invoice_num), '') as invoice_num,
          MAX(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ip.disc_taken), '[,[:space:]]', '', 'g'), '')::numeric, 0)) as disc_taken,
          MAX(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ip.ap_cash), '[,[:space:]]', '', 'g'), '')::numeric, 0)) as ap_cash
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
        AND (${invoice}::text IS NULL OR NULLIF(TRIM(pay.invoice_num), '') = ${invoice})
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
        AND (${discOnly}::text IS NULL OR discount > 0)
        AND (${period}::text IS NULL OR (
          check_date IS NOT NULL AND (
            CASE WHEN LENGTH(${period}) = 4 THEN TO_CHAR(check_date, 'YYYY') ELSE TO_CHAR(check_date, 'YYYY-MM') END
          ) = ${period}
        ))
    ),
    check_totals AS (
      SELECT
        tenant_tag,
        COALESCE(check_num, '') as check_num_key,
        check_date,
        COALESCE(vendor_num, '') as vendor_num_key,
        COALESCE(bank, '') as bank_key,
        COALESCE(NULLIF(MAX(check_amount), 0), SUM(applied)) as check_paid
      FROM filtered
      GROUP BY tenant_tag, COALESCE(check_num, ''), check_date, COALESCE(vendor_num, ''), COALESCE(bank, '')
    )
    SELECT
      f.tenant_tag,
      f.invoice_num,
      f.check_num,
      f.check_date,
      f.inv_date,
      f.due_date,
      f.vendor_num,
      f.vendor,
      f.bank,
      f.applied as paid,
      CASE
        WHEN ROW_NUMBER() OVER (
          PARTITION BY f.tenant_tag, COALESCE(f.check_num, ''), f.check_date, COALESCE(f.vendor_num, ''), COALESCE(f.bank, '')
          ORDER BY f.invoice_num NULLS LAST
        ) = 1 THEN ct.check_paid
        ELSE NULL
      END as check_amount_once,
      f.discount,
      COALESCE(f.invoice_amount, 0) as invoice_amount,
      f.days_to_pay,
      f.pay_status,
      COUNT(*) OVER() as total_rows,
      COALESCE((SELECT SUM(check_paid) FROM check_totals), 0) as total_paid,
      COALESCE(SUM(f.discount) OVER(), 0) as total_disc
    FROM filtered f
    INNER JOIN check_totals ct
      ON ct.tenant_tag = f.tenant_tag
      AND ct.check_num_key = COALESCE(f.check_num, '')
      AND ct.check_date IS NOT DISTINCT FROM f.check_date
      AND ct.vendor_num_key = COALESCE(f.vendor_num, '')
      AND ct.bank_key = COALESCE(f.bank, '')
    ORDER BY f.check_date DESC NULLS LAST, f.invoice_num
    LIMIT ${pageSize} OFFSET ${offset}
  `;

  const first = rows[0] || {};
  return {
    title: metricTitle(metric),
    subtitle: filters.length ? filters.join(" · ") : "AP payments",
    note: "Paid $ is one check-register amount per check. Applied $ is the cash on that invoice. Check $ is the check total, shown once per check.",
    grain: "payments",
    dash,
    amountLabel: "Paid $",
    gpLabel: "Discount $",
    totals: { rows: num(first.total_rows), revenue: num(first.total_paid), gp: num(first.total_disc) },
    columns: withTenantColumn(scope, [
      { key: "invoiceNum", label: "Invoice #" },
      { key: "checkNum", label: "Check #" },
      { key: "checkDate", label: "Check Date", format: "date" },
      { key: "invDate", label: "Invoice Date", format: "date" },
      { key: "dueDate", label: "Due Date", format: "date" },
      { key: "vendorNum", label: "Vendor #" },
      { key: "vendor", label: "Vendor" },
      { key: "bank", label: "Bank" },
      { key: "paid", label: "Applied $", format: "money", minWidth: "9.25rem" },
      { key: "discount", label: "Discount $", format: "money" },
      { key: "checkAmount", label: "Check $", format: "money", minWidth: "9.25rem" },
      { key: "invoiceAmount", label: "Invoice Amount", format: "money" },
      { key: "daysToPay", label: "Days to Pay", format: "number" },
      { key: "status", label: "Payment Status" },
    ]),
    rows: rows.map((r: any) =>
      attachDrillTenant(
        scope,
        {
          invoiceNum: r.invoice_num,
          checkNum: r.check_num,
          checkDate: r.check_date,
          invDate: r.inv_date,
          dueDate: r.due_date,
          vendorNum: r.vendor_num,
          vendor: r.vendor,
          bank: r.bank,
          paid: num(r.paid),
          discount: num(r.discount),
          checkAmount: r.check_amount_once == null || r.check_amount_once === "" ? null : num(r.check_amount_once),
          invoiceAmount: num(r.invoice_amount),
          daysToPay: r.days_to_pay == null ? null : num(r.days_to_pay),
          status: r.pay_status,
        },
        String(r.tenant_tag || "")
      )
    ),
    page,
    pageSize,
    totalRows: num(first.total_rows),
  };
}
