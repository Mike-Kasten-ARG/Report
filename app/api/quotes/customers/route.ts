import { getSql } from "../../../lib/db";
import {
  QUOTES_FAILED,
  presentFilterCatalog,
  tenantScopeFailedResponse,
} from "../../../lib/openOrderCombinedFilters";
import { num, parseQuoteQuery } from "../../../lib/openOrderQuery";
import { querySalesmanScope, requireApiTenantScope, salesmanByTenantUnnest, withProductExclusions } from "../../../lib/tenant-scope";
import { demoJson } from "../../../lib/demo/session";
import { resolveDemoOpenOrderQuery } from "../../../lib/demo/resolveIdentityFilter";
import { loadWhatIfScales } from "../../../lib/whatIf/loadScales";
import { restateQuoteCustomers } from "../../../lib/whatIf/restate";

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

    const [scales, ranked] = await Promise.all([
      loadWhatIfScales(request),
      sql`
      SELECT
        z.tenant_tag,
        z.cust,
        z.name,
        z.sales,
        z.quotes,
        z.converted,
        z.avg_quote,
        z.fulfilled_pct
      FROM (
        SELECT
          x.tenant_tag,
          x.cust,
          x.name,
          x.sales,
          x.quotes,
          x.converted,
          CASE WHEN x.quotes > 0 THEN x.sales / x.quotes ELSE 0 END as avg_quote,
          CASE WHEN x.quotes > 0 THEN ROUND((x.converted / x.quotes) * 100, 2) ELSE 0 END as fulfilled_pct,
          ROW_NUMBER() OVER (PARTITION BY x.tenant_tag ORDER BY x.sales DESC) as rn
        FROM (
          SELECT
            TRIM(h.tenant_id::text) as tenant_tag,
            COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust,
            MAX(COALESCE(NULLIF(TRIM(h.cust_name), ''), NULLIF(TRIM(h.name), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) as name,
            COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_tot), ',', ''), ' ', ''), '')::numeric, 0)), 0) as sales,
            COUNT(*)::numeric as quotes,
            COUNT(c.quote_num)::numeric as converted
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
          GROUP BY 1, 2
        ) x
        WHERE x.quotes > 0
      ) z
      WHERE z.rn <= 200
      ORDER BY z.sales DESC
    `,
    ]);

    const customers = ranked.map((r: any) => {
      const item: {
        cust: string;
        name: string;
        sales: number;
        quotes: number;
        converted: number;
        avgQuote: number;
        fulfilledPct: number;
        tenant?: string;
      } = {
        cust: String(r.cust || "Unknown"),
        name: String(r.name || r.cust || "Unknown"),
        sales: num(r.sales),
        quotes: num(r.quotes),
        converted: num(r.converted),
        avgQuote: num(r.avg_quote),
        fulfilledPct: num(r.fulfilled_pct),
      };
      if (scope.mode === "combined") item.tenant = String(r.tenant_tag || "");
      return item;
    });

    const catalogRows = ranked.map(function (r: any) {
      return {
        label: String(r.name || r.cust || "Unknown"),
        tenant_tag: r.tenant_tag,
      };
    });

    let sales = 0;
    let quotes = 0;
    let converted = 0;
    for (let i = 0; i < customers.length; i++) {
      sales += customers[i].sales;
      quotes += customers[i].quotes;
      converted += customers[i].converted;
    }

    const byFulfillment = customers.slice().sort((a, b) => b.fulfilledPct - a.fulfilledPct);
    const byAvg = customers.slice().sort((a, b) => b.avgQuote - a.avgQuote);

    const payload = withProductExclusions(
      {
        kpis: {
          avgQuote: quotes ? sales / quotes : 0,
          fulfilledPct: quotes ? (converted / quotes) * 100 : 0,
        },
        topSales: customers.slice(0, 12),
        topFulfillment: byFulfillment.slice(0, 5),
        bottomFulfillment: byFulfillment.slice(-5).reverse(),
        topAvg: byAvg.slice(0, 5),
        bottomAvg: byAvg.slice(-5).reverse(),
        customers: presentFilterCatalog(catalogRows, scope.mode === "combined"),
      },
      scoped.productExclusions
    );
    return demoJson(scales ? restateQuoteCustomers(payload, scales) : payload);
  } catch (e: unknown) {
    return tenantScopeFailedResponse(e, QUOTES_FAILED);
  }
}
