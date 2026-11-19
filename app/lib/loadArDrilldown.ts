import { getSql } from "./db";
import { DRILLDOWN_METRICS, EXPORT_ROW_MAX, emptyToNull } from "./drilldown";
import { num, parseArQuery } from "./arQuery";
import { displayFilterLabel } from "./demo/incomingFilterLabel";
import { resolveDemoArQuery } from "./demo/resolveIdentityFilter";
import { salesmanByTenantUnnest, type TenantScope } from "./tenant-scope";
import { attachDrillTenant, withTenantColumn } from "./tenantScopeQuery";
import { requireScopeForRequest } from "./tenantScopeRequest";

function metricTitle(metric: string) {
  return DRILLDOWN_METRICS[metric as keyof typeof DRILLDOWN_METRICS] || "Raw data";
}

export async function loadArDrilldown(
  request: Request,
  dash: "ar-open" | "ar-paid",
  options?: {
    allRows?: boolean;
    salesmanScope?: import("./auth/salesmanFilter").SalesmanScope | null;
    scope?: TenantScope;
  }
) {
  const scope = await requireScopeForRequest(request, options && options.scope);
  const tenantTags = scope.tenantTags;
  const sm = salesmanByTenantUnnest(scope);
  const companyTag = scope.primary.tag;
  const sql = getSql();
  const kind = dash === "ar-paid" ? "paid" : "open";
  const sessionSalesmanScope = scope.mode === "combined" ? null : options && options.salesmanScope;
  const parsed = Object.assign({}, parseArQuery(request, kind, sessionSalesmanScope), {
    companyTag: companyTag,
  });
  const incomingCustomer = parsed.customer;
  const q = await resolveDemoArQuery(parsed);
  const { searchParams } = new URL(request.url);
  const metric = emptyToNull(searchParams.get("metric")) || (dash === "ar-paid" ? "arPaid" : "arOpen");
  const startDate = q.startDate;
  const endDate = q.endDate;
  const salesman = q.salesman;
  const branch = q.branch;
  const customer = q.customer;
  const ageFilter = q.age;
  const dueFilter = q.dueBucket;
  const termsFilter = q.terms;
  const overdueFilter =
    metric === "arOverdue" || metric === "arOverdueAmt" || metric === "arOverduePct" ? "1" : q.overdue;
  const discounted = q.discounted;
  const paidOnTime = metric === "arPaidOnTime" ? "1" : q.paidOnTime;
  const gl = q.gl;
  const period = q.period;
  const invoice = q.invoice;
  const rawPage = parseInt(searchParams.get("page") || "0", 10);
  const page = options?.allRows ? 0 : Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 0;
  const pageSize = options?.allRows ? EXPORT_ROW_MAX : Math.max(1, Math.min(50, 100));
  const offset = page * pageSize;

  const filters: string[] = [];
  if (startDate) filters.push(`${startDate} to ${endDate}`);
  if (salesman) filters.push(`Salesman: ${salesman}`);
  if (branch) filters.push(`Branch: ${branch}`);
  if (customer) filters.push(`Customer: ${displayFilterLabel(incomingCustomer, customer)}`);
  if (ageFilter) filters.push(`Days open: ${ageFilter}`);
  if (dueFilter) filters.push(`Due bucket: ${dueFilter}`);
  if (termsFilter) filters.push(`Terms: ${termsFilter}`);
  if (overdueFilter) filters.push("Overdue");
  if (discounted) filters.push(discounted);
  if (paidOnTime) filters.push("Paid on time");
  if (gl) filters.push(`GL: ${gl}`);
  if (period) filters.push(`Period: ${period}`);
  if (invoice) filters.push(`Invoice: ${invoice}`);

  if (dash === "ar-open") {
    const rows = await sql`
      WITH parsed AS (
        SELECT
          TRIM(ar.tenant_id::text) as tenant_tag,
          NULLIF(TRIM(ar.invoice_num), '') as invoice_num,
          COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(ar.shipto), ''), NULLIF(TRIM(ar.cust_num), ''), 'Unknown') as customer,
          COALESCE(NULLIF(TRIM(ar.cust_num), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust_num,
          COALESCE(NULLIF(TRIM(ar.branch), ''), NULLIF(TRIM(h.branch), ''), 'Unknown') as branch,
          COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), NULLIF(TRIM(ar.slsmn), ''), 'Unknown') as salesman,
          COALESCE(NULLIF(TRIM(ar.terms), ''), 'Unknown') as terms,
          COALESCE(NULLIF(TRIM(ar.cust_po), ''), '') as cust_po,
          COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ar.total_amount), '[,[:space:]]', '', 'g'), '')::numeric, 0) as total_amount,
          COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ar.balance), '[,[:space:]]', '', 'g'), '')::numeric, 0) as balance,
          COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ar.disc_amt), '[,[:space:]]', '', 'g'), '')::numeric, 0) as disc_amt,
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
          END as due_date,
          CASE
            WHEN NULLIF(TRIM(ar.disc_due_date), '') IS NULL THEN NULL
            WHEN TRIM(ar.disc_due_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(ar.disc_due_date)::timestamp::date
            WHEN TRIM(ar.disc_due_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(ar.disc_due_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
            WHEN TRIM(ar.disc_due_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(ar.disc_due_date) from '^[0-9]{8}'), 'YYYYMMDD')
            ELSE NULL
          END as disc_due_date
        FROM public.nte_accounting_open_ar ar
        LEFT JOIN public.nte_invoice_h h ON NULLIF(TRIM(h.invoice_num), '') = NULLIF(TRIM(ar.invoice_num), '') AND TRIM(h.tenant_id::text) = TRIM(ar.tenant_id::text) AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
        WHERE 1=1
        AND TRIM(ar.tenant_id::text) = ANY(${tenantTags}::text[])
        AND EXISTS (
          SELECT 1 FROM unnest(${sm.tags}::text[], ${sm.restricted}::bool[], ${sm.codesCsv}::text[]) AS s(tag, r, c)
          WHERE TRIM(ar.tenant_id::text) = s.tag
            AND (NOT s.r OR LOWER(TRIM(COALESCE(NULLIF(TRIM(h.slsman), ''), NULLIF(TRIM(ar.slsmn), ''), ''))) = ANY(string_to_array(LOWER(s.c), ',')))
        )
        AND (${salesman}::text IS NULL OR (LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x) OR LOWER(NULLIF(TRIM(ar.slsmn), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x)))
          AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(ar.branch), ''), NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
          AND (
            ${customer}::text IS NULL
            OR LOWER(COALESCE(NULLIF(TRIM(ar.cust_num), ''), NULLIF(TRIM(h.cust_num), ''), '')) = LOWER(${customer})
            OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(ar.shipto), ''), NULLIF(TRIM(ar.cust_num), ''), 'Unknown')) = LOWER(${customer})
          )
          AND (${invoice}::text IS NULL OR NULLIF(TRIM(ar.invoice_num), '') = ${invoice})
      ),
      computed AS (
        SELECT
          *,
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
        WHERE (${ageFilter}::text IS NULL OR age_bucket = ${ageFilter})
          AND (${dueFilter}::text IS NULL OR due_bucket = ${dueFilter})
          AND (${termsFilter}::text IS NULL OR terms = ${termsFilter})
          AND (${overdueFilter}::text IS NULL OR is_overdue = 1)
      )
      SELECT
        tenant_tag,
        invoice_num,
        inv_date,
        due_date,
        cust_num,
        customer,
        branch,
        salesman,
        terms,
        cust_po,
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
      subtitle: filters.length ? filters.join(" · ") : "Open AR invoices",
      grain: "invoices",
      dash,
      amountLabel: "Balance Due",
      gpLabel: "Discount $",
      totals: { rows: num(first.total_rows), revenue: num(first.total_balance), gp: num(first.total_disc) },
      columns: withTenantColumn(scope, [
        { key: "invoiceNum", label: "Invoice #" },
        { key: "invDate", label: "Invoice Date", format: "date" },
        { key: "dueDate", label: "Due Date", format: "date" },
        { key: "custNum", label: "Customer #" },
        { key: "customer", label: "Customer" },
        { key: "branch", label: "Branch" },
        { key: "salesman", label: "Salesman" },
        { key: "terms", label: "Terms" },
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
            custNum: r.cust_num,
            customer: r.customer,
            branch: r.branch,
            salesman: r.salesman,
            terms: r.terms,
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
        TRIM(p.tenant_id::text) as tenant_tag,
        NULLIF(TRIM(p.invoice_num), '') as invoice_num,
        COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as customer,
        COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust_num,
        COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') as branch,
        COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown') as salesman,
        COALESCE(NULLIF(REGEXP_REPLACE(TRIM(p.amount), '[,[:space:]]', '', 'g'), '')::numeric, 0) as amount,
        COALESCE(NULLIF(REGEXP_REPLACE(TRIM(p.ap_cash), '[,[:space:]]', '', 'g'), '')::numeric, 0) as ap_cash,
        COALESCE(NULLIF(REGEXP_REPLACE(TRIM(p.disc_taken), '[,[:space:]]', '', 'g'), '')::numeric, 0) as disc_taken,
        COALESCE(NULLIF(REGEXP_REPLACE(TRIM(p.adj_taken), '[,[:space:]]', '', 'g'), '')::numeric, 0) as adj_taken,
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
          ELSE NULL
        END as due_date
      FROM public.nte_accounting_invoice_paid p
      LEFT JOIN public.nte_invoice_h h ON NULLIF(TRIM(h.invoice_num), '') = NULLIF(TRIM(p.invoice_num), '') AND TRIM(h.tenant_id::text) = TRIM(p.tenant_id::text) AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
      WHERE 1=1
        AND TRIM(p.tenant_id::text) = ANY(${tenantTags}::text[])
        AND EXISTS (
          SELECT 1 FROM unnest(${sm.tags}::text[], ${sm.restricted}::bool[], ${sm.codesCsv}::text[]) AS s(tag, r, c)
          WHERE TRIM(p.tenant_id::text) = s.tag
            AND (NOT s.r OR LOWER(TRIM(h.slsman)) = ANY(string_to_array(LOWER(s.c), ',')))
        )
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
        AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
        AND (
          ${customer}::text IS NULL
          OR LOWER(COALESCE(NULLIF(TRIM(h.cust_num), ''), '')) = LOWER(${customer})
          OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) = LOWER(${customer})
        )
        AND (${invoice}::text IS NULL OR NULLIF(TRIM(p.invoice_num), '') = ${invoice})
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
    filtered AS (
      SELECT c.*, d.disc_flag
      FROM computed c
      LEFT JOIN disc_cust d ON d.cust_num = c.cust_num AND d.tenant_tag = c.tenant_tag
      WHERE (${discounted}::text IS NULL OR d.disc_flag = ${discounted})
        AND (${paidOnTime}::text IS NULL OR c.on_time = 1)
        AND (${period}::text IS NULL OR (
          c.paid_date IS NOT NULL AND (
            CASE WHEN LENGTH(${period}) = 4 THEN TO_CHAR(c.paid_date, 'YYYY') ELSE TO_CHAR(c.paid_date, 'YYYY-MM') END
          ) = ${period}
        ))
        AND (${gl}::text IS NULL OR EXISTS (
          SELECT 1
          FROM public.nte_accounting_payments_ar pay
          WHERE NULLIF(TRIM(pay.invoice_num), '') = c.invoice_num
            AND TRIM(pay.tenant_id::text) = c.tenant_tag
            AND TRIM(pay.tenant_id::text) = ANY(${tenantTags}::text[])
            AND COALESCE(NULLIF(TRIM(pay.category), ''), NULLIF(TRIM(pay.misc_desc), ''), NULLIF(TRIM(pay.adj_gl), ''), 'Unknown') = ${gl}
        ))
    )
    SELECT
      tenant_tag,
      invoice_num,
      inv_date,
      paid_date,
      due_date,
      cust_num,
      customer,
      branch,
      salesman,
      amount,
      ap_cash,
      disc_taken,
      adj_taken,
      days_to_pay,
      disc_flag,
      CASE WHEN on_time = 1 THEN 'On time' ELSE 'Late' END as status,
      COUNT(*) OVER() as total_rows,
      COALESCE(SUM(amount) OVER(), 0) as total_paid,
      COALESCE(SUM(disc_taken) OVER(), 0) as total_disc
    FROM filtered
    ORDER BY paid_date DESC NULLS LAST, invoice_num
    LIMIT ${pageSize} OFFSET ${offset}
  `;

  const first = rows[0] || {};
  return {
    title: metricTitle(metric),
    subtitle: filters.length ? filters.join(" · ") : "Paid AR invoices",
    grain: "invoices",
    dash,
    amountLabel: "$ Paid",
    gpLabel: "Discounts Applied",
    totals: { rows: num(first.total_rows), revenue: num(first.total_paid), gp: num(first.total_disc) },
    columns: withTenantColumn(scope, [
      { key: "invoiceNum", label: "Invoice #" },
      { key: "invDate", label: "Invoice Date", format: "date" },
      { key: "paidDate", label: "Paid Date", format: "date" },
      { key: "dueDate", label: "Due Date", format: "date" },
      { key: "custNum", label: "Customer #" },
      { key: "customer", label: "Customer" },
      { key: "branch", label: "Branch" },
      { key: "salesman", label: "Salesman" },
      { key: "amount", label: "Amount", format: "money" },
      { key: "apCash", label: "Cash Applied", format: "money" },
      { key: "discTaken", label: "Discount", format: "money" },
      { key: "adjTaken", label: "Adjustment", format: "money" },
      { key: "daysToPay", label: "Days to Pay", format: "number" },
      { key: "discFlag", label: "Discounted?" },
      { key: "status", label: "Paid On Time" },
    ]),
    rows: rows.map((r: any) =>
      attachDrillTenant(
        scope,
        {
          invoiceNum: r.invoice_num,
          invDate: r.inv_date,
          paidDate: r.paid_date,
          dueDate: r.due_date,
          custNum: r.cust_num,
          customer: r.customer,
          branch: r.branch,
          salesman: r.salesman,
          amount: num(r.amount),
          apCash: num(r.ap_cash),
          discTaken: num(r.disc_taken),
          adjTaken: num(r.adj_taken),
          daysToPay: r.days_to_pay == null ? null : num(r.days_to_pay),
          discFlag: r.disc_flag,
          status: r.status,
        },
        String(r.tenant_tag || "")
      )
    ),
    page,
    pageSize,
    totalRows: num(first.total_rows),
  };
}
