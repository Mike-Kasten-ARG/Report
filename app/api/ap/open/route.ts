import { getSql } from "../../../lib/db";
import { labels, num, parseArQuery } from "../../../lib/arQuery";
import { requireApiTenantScope } from "../../../lib/tenant-scope";
import { demoJson } from "../../../lib/demo/session";
import { resolveDemoVendorFilter } from "../../../lib/demo/resolveIdentityFilter";
import { restateApOpen } from "../../../lib/whatIf/ap";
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
    const q = Object.assign({}, parseArQuery(request, "open", null), { companyTag: companyTag });
    const startDate = q.startDate;
    const endDate = q.endDate;
    const branch = q.branch;
    const vendor = await resolveDemoVendorFilter(q.vendor, companyTag);
    const ageFilter = q.age;
    const dueFilter = q.dueBucket;
    const termsFilter = q.terms;
    const overdueFilter = q.overdue;

    const [factRows, vendorRows] = await Promise.all([
      sql`
        WITH parsed AS (
          SELECT
            COALESCE(NULLIF(TRIM(ap.name), ''), NULLIF(TRIM(ap.vendor_num), ''), 'Unknown') as vendor,
            COALESCE(NULLIF(TRIM(ap.vendor_num), ''), 'Unknown') as vendor_num,
            COALESCE(NULLIF(TRIM(ap.branch), ''), 'Unknown') as branch,
            COALESCE(NULLIF(TRIM(ap.terms), ''), 'Unknown') as terms,
            COALESCE(NULLIF(REPLACE(REPLACE(TRIM(ap.balance), ',', ''), ' ', ''), '')::numeric, 0) as balance,
            COALESCE(NULLIF(REPLACE(REPLACE(TRIM(ap.disc_amt), ',', ''), ' ', ''), '')::numeric, 0) as disc_amt,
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
        )
        SELECT kind, label, n, balance, disc
        FROM (
          SELECT 'kpi' as kind, 'all' as label, COUNT(*)::numeric as n, COALESCE(SUM(balance), 0) as balance, COALESCE(SUM(disc_amt), 0) as disc
          FROM filtered
          UNION ALL
          SELECT 'overdue', 'all', COALESCE(SUM(is_overdue), 0), COALESCE(SUM(CASE WHEN is_overdue = 1 THEN balance ELSE 0 END), 0), 0
          FROM filtered
          UNION ALL
          SELECT 'terms', terms, COUNT(*)::numeric, COALESCE(SUM(balance), 0), 0
          FROM filtered
          GROUP BY terms
          UNION ALL
          SELECT 'overdue_vendor', vendor, COUNT(*)::numeric, COALESCE(SUM(balance), 0), 0
          FROM filtered
          WHERE is_overdue = 1
          GROUP BY vendor
          UNION ALL
          SELECT 'age', age_bucket, COUNT(*)::numeric, COALESCE(SUM(balance), 0), 0
          FROM filtered
          GROUP BY age_bucket
          UNION ALL
          SELECT 'disc_year', TO_CHAR(inv_date, 'YYYY'), 0, 0, COALESCE(SUM(disc_amt), 0)
          FROM filtered
          WHERE inv_date IS NOT NULL
            AND EXTRACT(YEAR FROM inv_date) IN (2024, 2025, 2026)
          GROUP BY 2
        ) x
      `,
      sql`
        SELECT DISTINCT COALESCE(NULLIF(TRIM(ap.name), ''), NULLIF(TRIM(ap.vendor_num), ''), 'Unknown') as label
        FROM public.nte_accounting_open_ap ap
      WHERE 1=1
        AND TRIM(ap.tenant_id::text) = ANY(${tenantTags}::text[])
      ORDER BY label
        LIMIT 400
      `,
    ]);

    const kpi = { invoices: 0, balance: 0, discount: 0, overdueInvoices: 0, overdueAmt: 0 };
    const terms: { label: string; value: number }[] = [];
    const overdueVendors: { name: string; total: number; count: number }[] = [];
    const ageMap: Record<string, number> = {};
    const discounts: { period: string; value: number }[] = [];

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
      } else if (kind === "overdue_vendor") {
        overdueVendors.push({ name: label, total: balance, count: count });
      } else if (kind === "age") {
        ageMap[label] = balance;
      } else if (kind === "disc_year") {
        discounts.push({ period: label, value: num(row.disc) });
      }
    }

    terms.sort((a, b) => b.value - a.value);
    overdueVendors.sort((a, b) => b.total - a.total);
    const discMap: Record<string, number> = {};
    for (let i = 0; i < discounts.length; i++) {
      discMap[discounts[i].period] = discounts[i].value;
    }
    const trendYears = ["2024", "2025", "2026"];
    const trend = trendYears.map((year) => ({ period: year, value: discMap[year] || 0 }));
    const overdueTop = overdueVendors.slice(0, 12);
    const overdueTotal = overdueTop.reduce((sum, row) => sum + row.total, 0);
    const aging = ["0-30", "31-60", "61-90", "91-150", "150+", "Unknown"]
      .map((label) => ({ label: label + " Days", value: ageMap[label] || 0 }))
      .filter((row) => row.value > 0);

    const payload = {
      kpis: {
        ...kpi,
        overduePct: kpi.balance > 0 ? (kpi.overdueAmt / kpi.balance) * 100 : 0,
      },
      terms: terms,
      overdue: overdueTop.map((row) => ({
        ...row,
        pct: overdueTotal > 0 ? (row.total / overdueTotal) * 100 : 0,
      })),
      aging: aging,
      discounts: trend,
      vendors: labels(vendorRows, "label"),
      selectedVendor: vendor || "",
    };
    const scenario = scenarioFromRequest(request);
    return demoJson(scenario ? restateApOpen(payload, scenario) : payload);
  } catch (e: any) {
    return internalErrorResponse(e, "ap/open");
  }
}
