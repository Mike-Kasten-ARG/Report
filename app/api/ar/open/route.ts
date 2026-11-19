import { getSql } from "../../../lib/db";
import { collapseArOpenCatalog, num, parseArQuery } from "../../../lib/arQuery";
import { loadOpenArPosition, openArKpisFromPosition } from "../../../lib/openArOverdue";
import { querySalesmanScope, requireApiTenantScope, salesmanByTenantUnnest, withProductExclusions } from "../../../lib/tenant-scope";
import { AUDIT_ACTIONS } from "../../../lib/audit";
import { parseExportFormat, respondTableExport } from "../../../lib/export";
import { loadArDrilldown } from "../../../lib/loadArDrilldown";
import { demoJson } from "../../../lib/demo/session";
import { resolveDemoArQuery } from "../../../lib/demo/resolveIdentityFilter";
import { shouldJoinInvoiceHForAr } from "../../../lib/executiveOverviewMode";
import { restateArOpen } from "../../../lib/whatIf/ar";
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
    const sm = salesmanByTenantUnnest(scope);
    const salesmanScope = scope.mode === "combined" ? null : querySalesmanScope(scope);
    const format = parseExportFormat(request);
    if (format) {
      const data: any = await loadArDrilldown(request, "ar-open", {
        allRows: true,
        scope: scope,
        salesmanScope: salesmanScope,
      });
      const rows = Array.isArray(data.rows) ? data.rows : [];
      const truncated = Number(data.totalRows || 0) > rows.length;
      return respondTableExport({
        request: request,
        tenant: scoped.tenant,
        format: format,
        action: AUDIT_ACTIONS.EXPORT_AR_OPEN,
        entityId: "ar-open",
        filenameBase: "ar-open-invoices",
        sheetName: "Open AR",
        columns: Array.isArray(data.columns) ? data.columns : [],
        rows: rows,
        note: data.subtitle,
        truncated: truncated,
        totalRows: Number(data.totalRows || rows.length),
      });
    }
    const companyTag = scope.primary.tag;
    const sql = getSql();
    const q = await resolveDemoArQuery(
      Object.assign({}, parseArQuery(request, "open", salesmanScope), { companyTag: companyTag })
    );
    const startDate = q.startDate;
    const endDate = q.endDate;
    const salesman = q.salesman;
    const joinHeader = shouldJoinInvoiceHForAr(salesman) || sm.needed;
    const branch = q.branch;
    const customer = q.customer;
    const ageFilter = q.age;
    const dueFilter = q.dueBucket;
    const termsFilter = q.terms;
    const overdueFilter = q.overdue;

    const positionP = loadOpenArPosition({
      companyTag: companyTag,
      tenantTags: tenantTags,
      scope: scope,
      salesman: salesman,
      branch: branch,
      customer: customer,
      startDate: startDate,
      endDate: endDate,
      age: ageFilter,
      dueBucket: dueFilter,
      terms: termsFilter,
      overdueOnly: overdueFilter,
    });
    const [factRows, customerRows, position] = await Promise.all([
      sql`
        WITH parsed AS (
          SELECT
            TRIM(ar.tenant_id::text) as tenant_tag,
            NULLIF(TRIM(ar.invoice_num), '') as invoice_num,
            COALESCE(NULLIF(TRIM(ar.shipto), ''), NULLIF(TRIM(ar.cust_num), ''), 'Unknown') as customer,
            COALESCE(NULLIF(TRIM(ar.cust_num), ''), 'Unknown') as cust_num,
            COALESCE(NULLIF(TRIM(ar.branch), ''), NULLIF(TRIM(h.branch), ''), 'Unknown') as branch,
            LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), NULLIF(TRIM(ar.slsmn), ''), 'Unknown')) as salesman_key,
            COALESCE(NULLIF(TRIM(ar.terms), ''), 'Unknown') as terms,
            COALESCE(NULLIF(REPLACE(REPLACE(TRIM(ar.balance), ',', ''), ' ', ''), '')::numeric, 0) as balance,
            COALESCE(NULLIF(REPLACE(REPLACE(TRIM(ar.disc_amt), ',', ''), ' ', ''), '')::numeric, 0) as disc_amt,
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
              WHEN TRIM(ar.disc_due_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(ar.disc_due_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
              WHEN TRIM(ar.disc_due_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(ar.disc_due_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
              WHEN TRIM(ar.disc_due_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(ar.disc_due_date) from '^[0-9]{8}'), 'YYYYMMDD')
              ELSE NULL
            END as disc_due_date
          FROM public.nte_accounting_open_ar ar
          LEFT JOIN public.nte_invoice_h h ON (${joinHeader}::boolean)
            AND h.invoice_num = NULLIF(TRIM(ar.invoice_num), '')
            AND TRIM(h.tenant_id::text) = TRIM(ar.tenant_id::text)
            AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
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
            CASE WHEN due_date IS NOT NULL AND due_date < (now() AT TIME ZONE 'America/New_York')::date THEN 1 ELSE 0 END as is_overdue,
            CASE WHEN disc_due_date IS NOT NULL AND disc_due_date >= (now() AT TIME ZONE 'America/New_York')::date THEN disc_amt ELSE 0 END as potential_disc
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
        SELECT kind, label, n, balance, disc, tenant_tag, cust_num
        FROM (
          SELECT
            'kpi' as kind,
            'all' as label,
            COUNT(*)::numeric as n,
            COALESCE(SUM(balance), 0) as balance,
            COALESCE(SUM(potential_disc), 0) as disc,
            NULL::text as tenant_tag,
            NULL::text as cust_num
          FROM filtered
          UNION ALL
          SELECT
            'overdue',
            'all',
            COALESCE(SUM(is_overdue), 0),
            COALESCE(SUM(CASE WHEN is_overdue = 1 THEN balance ELSE 0 END), 0),
            0,
            NULL::text,
            NULL::text
          FROM filtered
          UNION ALL
          SELECT 'terms', terms, COUNT(*)::numeric, COALESCE(SUM(balance), 0), 0, NULL::text, NULL::text
          FROM filtered
          GROUP BY terms
          UNION ALL
          SELECT
            'overdue_cust',
            COALESCE(NULLIF(n.cust_nm, ''), o.cust_num),
            o.n,
            o.balance,
            0,
            o.tenant_tag,
            o.cust_num
          FROM (
            SELECT
              tenant_tag,
              cust_num,
              COUNT(*)::numeric as n,
              COALESCE(SUM(balance), 0) as balance
            FROM filtered
            WHERE is_overdue = 1
            GROUP BY tenant_tag, cust_num
            ORDER BY 4 DESC
            LIMIT 12
          ) o
          LEFT JOIN LATERAL (
            SELECT NULLIF(TRIM(h.cust_nm), '') as cust_nm
            FROM public.nte_invoice_h h
            WHERE h.tenant_id = o.tenant_tag
              AND h.cust_num = o.cust_num
              AND NULLIF(TRIM(h.cust_nm), '') IS NOT NULL
            ORDER BY h.inv_date DESC, h.invoice_num DESC
            LIMIT 1
          ) n ON true
        ) x
      `,
      sql`
        WITH ar_cust AS (
          SELECT DISTINCT
            TRIM(ar.tenant_id::text) as tenant_tag,
            COALESCE(NULLIF(TRIM(ar.cust_num), ''), 'Unknown') as label
          FROM public.nte_accounting_open_ar ar
          LEFT JOIN public.nte_invoice_h h ON (${joinHeader}::boolean)
            AND h.invoice_num = NULLIF(TRIM(ar.invoice_num), '')
            AND TRIM(h.tenant_id::text) = TRIM(ar.tenant_id::text)
            AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
          WHERE 1=1
            AND TRIM(ar.tenant_id::text) = ANY(${tenantTags}::text[])
            AND EXISTS (
              SELECT 1 FROM unnest(${sm.tags}::text[], ${sm.restricted}::bool[], ${sm.codesCsv}::text[]) AS s(tag, r, c)
              WHERE TRIM(ar.tenant_id::text) = s.tag
                AND (NOT s.r OR LOWER(TRIM(COALESCE(NULLIF(TRIM(h.slsman), ''), NULLIF(TRIM(ar.slsmn), ''), ''))) = ANY(string_to_array(LOWER(s.c), ',')))
            )
        )
        SELECT
          c.tenant_tag,
          c.label,
          COALESCE(NULLIF(n.name, ''), '') as name
        FROM ar_cust c
        LEFT JOIN LATERAL (
          SELECT NULLIF(TRIM(h.cust_nm), '') as name
          FROM public.nte_invoice_h h
          WHERE h.tenant_id = c.tenant_tag
            AND h.cust_num = c.label
            AND NULLIF(TRIM(h.cust_nm), '') IS NOT NULL
          ORDER BY h.inv_date DESC, h.invoice_num DESC
          LIMIT 1
        ) n ON true
        ORDER BY label
      `,
      positionP,
    ]);

    const kpi = {
      invoices: 0,
      balance: 0,
      discount: 0,
      overdueInvoices: 0,
      overdueAmt: 0,
    };
    const terms: { label: string; value: number }[] = [];
    const overdueCust: { name: string; cust: string; total: number; count: number; tenant?: string }[] = [];

    for (let i = 0; i < factRows.length; i++) {
      const row = factRows[i];
      const kind = String(row.kind || "");
      const label = String(row.label || "Unknown");
      const count = num(row.n);
      const balance = num(row.balance);
      if (kind === "kpi") {
        kpi.invoices = count;
        kpi.balance = balance;
        kpi.discount = num(row.disc);
      } else if (kind === "overdue") {
        kpi.overdueInvoices = count;
        kpi.overdueAmt = balance;
      } else if (kind === "terms") {
        terms.push({ label: label, value: count });
      } else if (kind === "overdue_cust") {
        const cust = String(row.cust_num || "").trim() || label;
        const item: { name: string; cust: string; total: number; count: number; tenant?: string } = {
          name: label,
          cust: cust,
          total: balance,
          count: count,
        };
        if (scope.mode === "combined") {
          item.tenant = String(row.tenant_tag || "");
        }
        overdueCust.push(item);
      }
    }

    const shared = openArKpisFromPosition(position);
    if (shared.ready) {
      kpi.balance = shared.balance;
      kpi.overdueAmt = shared.overdueAmt;
      kpi.overdueInvoices = shared.overdueInvoices;
      if (!kpi.invoices) kpi.invoices = shared.invoices;
    }

    terms.sort((a, b) => b.value - a.value);
    overdueCust.sort((a, b) => b.total - a.total);
    const overdueTop = overdueCust.slice(0, 12);
    const overdueTotal = overdueTop.reduce((sum, row) => sum + row.total, 0);
    const collapsed = collapseArOpenCatalog(customerRows);
    const catalog = collapsed.customers;
    let selectedCustomerName = "";
    if (customer) {
      selectedCustomerName = String(collapsed.names[customer] || "").trim();
      if (!selectedCustomerName) selectedCustomerName = customer;
    }

    const payload = withProductExclusions({
      kpis: {
        ...kpi,
        overduePct: shared.ready ? shared.overduePct : kpi.balance > 0 ? (kpi.overdueAmt / kpi.balance) * 100 : 0,
      },
      terms: terms,
      overdue: overdueTop.map((row) => ({
        ...row,
        pct: overdueTotal > 0 ? (row.total / overdueTotal) * 100 : 0,
      })),
      customers: catalog,
      selectedCustomer: customer || "",
      selectedCustomerName: selectedCustomerName,
    }, scoped.productExclusions);
    const scenario = scenarioFromRequest(request);
    return demoJson(scenario ? restateArOpen(payload, scenario) : payload);
  } catch (e: any) {
    return internalErrorResponse(e, "ar/open");
  }
}
