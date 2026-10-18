import { NextResponse } from "next/server";
import { getSql } from "../../../lib/db";
import { num, parseOpenOrderQuery } from "../../../lib/openOrderQuery";
import { requireApiTenant } from "../../../lib/auth/sessionTenant";
import { demoJson } from "../../../lib/demo/session";
import { resolveDemoOpenOrderQuery } from "../../../lib/demo/resolveIdentityFilter";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const companyTag = scoped.companyTag;
    const sql = getSql();
    const q = await resolveDemoOpenOrderQuery(
      Object.assign({}, parseOpenOrderQuery(request, scoped.salesmanScope), { companyTag: companyTag })
    );
    const startDate = q.startDate;
    const endDate = q.endDate;
    const salesman = q.salesman;
    const branch = q.branch;
    const warehouse = q.warehouse;
    const writer = q.writer;
    const customer = q.customer;
    const shpvia = q.shpvia;

    const ranked = await sql`
      SELECT
        x.cust,
        x.name,
        x.sales,
        x.quotes,
        x.converted,
        CASE WHEN x.quotes > 0 THEN x.sales / x.quotes ELSE 0 END as avg_quote,
        CASE WHEN x.quotes > 0 THEN ROUND((x.converted / x.quotes) * 100, 2) ELSE 0 END as fulfilled_pct
      FROM (
        SELECT
          COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust,
          MAX(COALESCE(NULLIF(TRIM(h.cust_name), ''), NULLIF(TRIM(h.name), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown')) as name,
          COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_tot), ',', ''), ' ', ''), '')::numeric, 0)), 0) as sales,
          COUNT(*)::numeric as quotes,
          COUNT(c.quote_num)::numeric as converted
        FROM public.nte_quotes_h h
        LEFT JOIN (
          SELECT DISTINCT NULLIF(TRIM(quote_num), '') as quote_num
          FROM public.nte_quotes_converted
          WHERE (${companyTag}::text IS NULL OR TRIM(tenant_id::text) = ${companyTag})
        ) c ON c.quote_num = NULLIF(TRIM(h.order_num), '')
        WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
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
          AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
          AND (${warehouse}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.whse), ''), 'Unknown')) = LOWER(${warehouse}))
          AND (${writer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.writer), ''), 'Unknown')) = LOWER(${writer}))
          AND (
            ${customer}::text IS NULL
            OR LOWER(COALESCE(NULLIF(TRIM(h.cust_num), ''), '')) = LOWER(${customer})
            OR LOWER(COALESCE(NULLIF(TRIM(h.cust_name), ''), NULLIF(TRIM(h.name), ''), 'Unknown')) = LOWER(${customer})
          )
          AND (${shpvia}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.shpvia), ''), 'Unknown')) = LOWER(${shpvia}))
        GROUP BY COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown')
      ) x
      WHERE x.quotes > 0
      ORDER BY x.sales DESC
      LIMIT 200
    `;

    const customers = ranked.map((r: any) => ({
      cust: String(r.cust || "Unknown"),
      name: String(r.name || r.cust || "Unknown"),
      sales: num(r.sales),
      quotes: num(r.quotes),
      converted: num(r.converted),
      avgQuote: num(r.avg_quote),
      fulfilledPct: num(r.fulfilled_pct),
    }));

    const names = [];
    for (let i = 0; i < customers.length; i++) names.push(customers[i].name);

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

    return demoJson({
      kpis: {
        avgQuote: quotes ? sales / quotes : 0,
        fulfilledPct: quotes ? (converted / quotes) * 100 : 0,
      },
      topSales: customers.slice(0, 12),
      topFulfillment: byFulfillment.slice(0, 5),
      bottomFulfillment: byFulfillment.slice(-5).reverse(),
      topAvg: byAvg.slice(0, 5),
      bottomAvg: byAvg.slice(-5).reverse(),
      customers: names,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
