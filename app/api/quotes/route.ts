import { getSql } from "../../lib/db";
import { QUOTES_FAILED, tenantScopeFailedResponse } from "../../lib/openOrderCombinedFilters";
import { labels, num, parseQuoteQuery } from "../../lib/openOrderQuery";
import {
  accumulateQuoteDashboardKpis,
  quoteDashboardDaysLeft,
  quoteDashboardStatus,
} from "../../lib/quoteDashboardStatus";
import {
  querySalesmanScope,
  requireApiTenantScope,
  salesmanByTenantUnnest,
  sliceScopeToSingleTenant,
  withProductExclusions,
  type TenantScope,
} from "../../lib/tenant-scope";
import { demoJson } from "../../lib/demo/session";
import { resolveDemoOpenOrderQuery } from "../../lib/demo/resolveIdentityFilter";
import {
  mergeQuoteDashSlices,
  presentQuoteDash,
  type QuoteDashSlice,
} from "../../lib/quotesMerge";
import { loadWhatIfScales } from "../../lib/whatIf/loadScales";
import { restateQuotes } from "../../lib/whatIf/restate";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function parseDate(value: unknown) {
  const text = String(value || "").trim();
  if (!text) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) {
    const d = new Date(text.slice(0, 10) + "T00:00:00Z");
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(text);
  return Number.isNaN(d.getTime()) ? null : d;
}

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const scope = scoped.scope;
    const scales = await loadWhatIfScales(request);
    if (scope.mode === "combined" && scope.tenantTags.length > 1) {
      const parts = await Promise.all(
        scope.tenantTags.map(function (tag) {
          return loadQuotesSlice(sliceScopeToSingleTenant(scope, tag), request);
        })
      );
      const presented = presentQuoteDash(mergeQuoteDashSlices(parts), true);
      return demoJson(
        withProductExclusions(scales ? restateQuotes(presented, scales) : presented, scoped.productExclusions)
      );
    }
    const presented = presentQuoteDash(await loadQuotesSlice(scope, request), false);
    return demoJson(
      withProductExclusions(scales ? restateQuotes(presented, scales) : presented, scoped.productExclusions)
    );
  } catch (e: unknown) {
    return tenantScopeFailedResponse(e, QUOTES_FAILED);
  }
}

async function loadQuotesSlice(scope: TenantScope, request: Request): Promise<QuoteDashSlice> {
  const tenantTags = scope.tenantTags;
  const sm = salesmanByTenantUnnest(scope);
  const salesmanScope = querySalesmanScope(scope);
  const companyTag = scope.primary.tag;
  const sql = getSql();
  const q = await resolveDemoOpenOrderQuery(
    Object.assign({}, parseQuoteQuery(request, salesmanScope), { companyTag: companyTag })
  );
  const startDate = q.startDate;
  const endDate = q.endDate;
  const salesman = q.salesman;
  const branch = q.branch;
  const branchTenant = q.branchTenant;
  const warehouse = q.warehouse;
  const warehouseTenant = q.warehouseTenant;
  const writer = q.writer;
  const writerTenant = q.writerTenant;
  const customer = q.customer;
  const customerTenant = q.customerTenant;
  const shpvia = q.shpvia;
  const shpviaTenant = q.shpviaTenant;
  const expireDays = q.expireDays;
  const expireN = expireDays && expireDays !== "expired" ? parseInt(expireDays, 10) : NaN;

  const [quoteRows, warehouseRows, writerRows, customerRows] = await Promise.all([
    sql`
        SELECT
          NULLIF(TRIM(h.order_num), '') as order_num,
          COALESCE(NULLIF(TRIM(h.cust_name), ''), NULLIF(TRIM(h.name), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as customer_name,
          COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust,
          COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') as branch,
          COALESCE(NULLIF(TRIM(h.whse), ''), 'Unknown') as warehouse,
          COALESCE(NULLIF(TRIM(h.writer), ''), 'Unknown') as writer,
          COALESCE(NULLIF(TRIM(h.shpvia), ''), 'Unknown') as shpvia,
          COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_tot), ',', ''), ' ', ''), '')::numeric, 0) as sales,
          COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.gp), ',', ''), ' ', ''), '')::numeric, 0) as gp,
          CASE
            WHEN NULLIF(TRIM(h.quote_date), '') IS NULL THEN NULL
            WHEN TRIM(h.quote_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h.quote_date)::timestamp::date
            WHEN TRIM(h.quote_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
            WHEN TRIM(h.quote_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
            WHEN TRIM(h.quote_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
            WHEN TRIM(h.quote_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{8}'), 'YYYYMMDD')
            ELSE NULL
          END as quote_date,
          CASE
            WHEN NULLIF(TRIM(h.exp_date), '') IS NULL THEN NULL
            WHEN TRIM(h.exp_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h.exp_date)::timestamp::date
            WHEN TRIM(h.exp_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(h.exp_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
            WHEN TRIM(h.exp_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(h.exp_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
            WHEN TRIM(h.exp_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(h.exp_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
            WHEN TRIM(h.exp_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(h.exp_date) from '^[0-9]{8}'), 'YYYYMMDD')
            ELSE NULL
          END as exp_date,
          (c.quote_num IS NOT NULL) as converted
        FROM public.nte_quotes_h h
        LEFT JOIN (
          SELECT DISTINCT TRIM(tenant_id::text) as tenant_tag, NULLIF(TRIM(quote_num), '') as quote_num
          FROM public.nte_quotes_converted
          WHERE TRIM(tenant_id::text) = ANY(${tenantTags}::text[])
        ) c ON c.quote_num = NULLIF(TRIM(h.order_num), '') AND c.tenant_tag = TRIM(h.tenant_id::text)
        WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
        AND EXISTS (
          SELECT 1 FROM unnest(${sm.tags}::text[], ${sm.restricted}::bool[], ${sm.codesCsv}::text[]) AS s(tag, r, c)
          WHERE TRIM(h.tenant_id::text) = s.tag
            AND (NOT s.r OR LOWER(TRIM(h.slsman)) = ANY(string_to_array(LOWER(s.c), ',')))
        )
        AND (${startDate}::date IS NULL OR (
          CASE
            WHEN NULLIF(TRIM(h.quote_date), '') IS NULL THEN NULL
            WHEN TRIM(h.quote_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h.quote_date)::timestamp::date
            WHEN TRIM(h.quote_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
            WHEN TRIM(h.quote_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
            WHEN TRIM(h.quote_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
            WHEN TRIM(h.quote_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{8}'), 'YYYYMMDD')
            ELSE NULL
          END
        ) BETWEEN ${startDate}::date AND ${endDate}::date)
          AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
          AND (
            ${branch}::text IS NULL
            OR (
              (${branchTenant}::text = '' OR TRIM(h.tenant_id::text) = ${branchTenant})
              AND COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch}
            )
          )
          AND (
            ${warehouse}::text IS NULL
            OR (
              (${warehouseTenant}::text = '' OR TRIM(h.tenant_id::text) = ${warehouseTenant})
              AND LOWER(COALESCE(NULLIF(TRIM(h.whse), ''), 'Unknown')) = LOWER(${warehouse})
            )
          )
          AND (
            ${writer}::text IS NULL
            OR (
              (${writerTenant}::text = '' OR TRIM(h.tenant_id::text) = ${writerTenant})
              AND LOWER(COALESCE(NULLIF(TRIM(h.writer), ''), 'Unknown')) = LOWER(${writer})
            )
          )
          AND (
            ${customer}::text IS NULL
            OR (
              (${customerTenant}::text = '' OR TRIM(h.tenant_id::text) = ${customerTenant})
              AND (
                LOWER(COALESCE(NULLIF(TRIM(h.cust_num), ''), '')) = LOWER(${customer})
                OR LOWER(COALESCE(NULLIF(TRIM(h.cust_name), ''), NULLIF(TRIM(h.name), ''), 'Unknown')) = LOWER(${customer})
              )
            )
          )
          AND (
            ${shpvia}::text IS NULL
            OR (
              (${shpviaTenant}::text = '' OR TRIM(h.tenant_id::text) = ${shpviaTenant})
              AND LOWER(COALESCE(NULLIF(TRIM(h.shpvia), ''), 'Unknown')) = LOWER(${shpvia})
            )
          )
      `,
    sql`
        SELECT DISTINCT COALESCE(NULLIF(TRIM(h.whse), ''), 'Unknown') as label
        FROM public.nte_quotes_h h
      WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
      ORDER BY label
        LIMIT 200
      `,
    sql`
        SELECT DISTINCT COALESCE(NULLIF(TRIM(h.writer), ''), 'Unknown') as label
        FROM public.nte_quotes_h h
      WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
      ORDER BY label
        LIMIT 200
      `,
    sql`
        SELECT DISTINCT COALESCE(NULLIF(TRIM(h.cust_name), ''), NULLIF(TRIM(h.name), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as label
        FROM public.nte_quotes_h h
      WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
      ORDER BY label
        LIMIT 400
      `,
  ]);

  const now = new Date();
  const rows = quoteRows
    .map((r: any) => {
      const exp = parseDate(r.exp_date);
      const quoteDate = parseDate(r.quote_date);
      const converted = Boolean(r.converted);
      const status = quoteDashboardStatus(converted, exp, now);
      const daysLeft = quoteDashboardDaysLeft(exp, now);
      return {
        sales: num(r.sales),
        gp: num(r.gp),
        branch: String(r.branch || "Unknown"),
        status: status,
        quoteDate: quoteDate,
        daysLeft: daysLeft,
        converted: converted,
      };
    })
    .filter((r: any) => {
      if (!expireDays) return true;
      if (expireDays === "expired") return r.status === "Expired";
      if (!Number.isNaN(expireN)) return r.status === "Open" && r.daysLeft != null && r.daysLeft >= 0 && r.daysLeft <= expireN;
      return true;
    });

  const kpis = accumulateQuoteDashboardKpis(rows);
  const branchMap: Record<string, number> = {};
  const monthMap: Record<string, { quotes: number; converted: number }> = {};

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    branchMap[row.branch] = (branchMap[row.branch] || 0) + 1;
    if (row.quoteDate) {
      const month =
        row.quoteDate.getFullYear() + "-" + String(row.quoteDate.getMonth() + 1).padStart(2, "0");
      if (!monthMap[month]) monthMap[month] = { quotes: 0, converted: 0 };
      monthMap[month].quotes += 1;
      if (row.converted) monthMap[month].converted += 1;
    }
  }

  const branches = Object.keys(branchMap)
    .map((label) => ({ label: label, value: branchMap[label] }))
    .sort((a, b) => b.value - a.value);

  const timeline = Object.keys(monthMap)
    .sort()
    .map((month) => ({
      month: month,
      quotes: monthMap[month].quotes,
      converted: monthMap[month].converted,
    }));

  return {
    tag: scope.primary.tag,
    kpis: kpis,
    branches: branches,
    timeline: timeline,
    warehouses: labels(warehouseRows, "label"),
    writers: labels(writerRows, "label"),
    customers: labels(customerRows, "label"),
  };
}
