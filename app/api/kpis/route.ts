import { NextResponse } from "next/server";
import { getSql, parseYearMonth } from "../../lib/db";
import { ytdLytdWindow } from "../../lib/years";
import { requireApiTenant } from "../../lib/auth/sessionTenant";

export const dynamic = "force-dynamic";

function trendLabel(current: number, previous: number, vsLabel: string) {
  if (previous <= 0) return { text: undefined as string | undefined, up: undefined as boolean | undefined };
  const pct = ((current - previous) / previous) * 100;
  const rounded = Math.round(pct * 10) / 10;
  return {
    text: `${rounded >= 0 ? "+" : ""}${rounded}% vs ${vsLabel}`,
    up: rounded >= 0,
  };
}

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const companyTag = scoped.companyTag;
    const sql = getSql();
    const { startDate, endDate, salesman, branch, year, month, productLine, priceGroup } = parseYearMonth(request);
    const ytd = ytdLytdWindow(year, month);
    const compareYear = ytd.compareYear;
    const yoyStart = ytd.ytdStart;
    const yoyEnd = ytd.ytdEnd;
    const prevStart = ytd.lytdStart;
    const prevEnd = ytd.lytdEnd;

    const kpi = await sql`
      SELECT
        COUNT(*) as invoice_count,
        COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric), 0) as mdse_amt,
        COUNT(DISTINCT NULLIF(TRIM(h.cust_num), '')) AS active_customers
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
        AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
            AND (${companyTag}::text IS NULL OR TRIM(ddim.tenant_id::text) = ${companyTag})
            AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
            AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
        ))
    `;
    const gp = await sql`
      SELECT
        COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h.inv_net_gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric), 0) as total_gp
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
        AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
            AND (${companyTag}::text IS NULL OR TRIM(ddim.tenant_id::text) = ${companyTag})
            AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
            AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
        ))
    `;
    const m = await sql`
      SELECT
        TO_CHAR(h.inv_date::date, 'YYYY-MM') as month,
        COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric), 0) as revenue,
        COUNT(*) as invoices
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND h.inv_date IS NOT NULL AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
        AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
            AND (${companyTag}::text IS NULL OR TRIM(ddim.tenant_id::text) = ${companyTag})
            AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
            AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
        ))
      GROUP BY TO_CHAR(h.inv_date::date, 'YYYY-MM')
      ORDER BY month ASC
    `;
    const yoy = await sql`
      SELECT
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${yoyStart}::date AND ${yoyEnd}::date THEN NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric END), 0) as current_mdse,
        COUNT(CASE WHEN h.inv_date::date BETWEEN ${yoyStart}::date AND ${yoyEnd}::date THEN 1 END) as current_count,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${prevStart}::date AND ${prevEnd}::date THEN NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric END), 0) as prev_mdse,
        COUNT(CASE WHEN h.inv_date::date BETWEEN ${prevStart}::date AND ${prevEnd}::date THEN 1 END) as prev_count
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND h.inv_date::date BETWEEN ${prevStart}::date AND ${yoyEnd}::date
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
        AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
            AND (${companyTag}::text IS NULL OR TRIM(ddim.tenant_id::text) = ${companyTag})
            AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
            AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
        ))
    `;

    const totalRev = Number(kpi[0]?.mdse_amt) || 0;
    const invCount = Number(kpi[0]?.invoice_count) || 0;
    const totalGp = Number(gp[0]?.total_gp) || 0;
    const currentRevenue = Number(yoy[0]?.current_mdse) || 0;
    const previousRevenue = Number(yoy[0]?.prev_mdse) || 0;
    const currentInvoices = Number(yoy[0]?.current_count) || 0;
    const previousInvoices = Number(yoy[0]?.prev_count) || 0;
    const revTrend = trendLabel(currentRevenue, previousRevenue, ytd.vsLabel);
    const invTrend = trendLabel(currentInvoices, previousInvoices, ytd.vsLabel);
    const periodSuffix = year && month ? `-${String(month).padStart(2, "0")}` : "";
    return NextResponse.json({
      totalRevenue: totalRev,
      invoiceCount: invCount,
      avgInvoiceValue: invCount > 0 ? Math.round((totalRev / invCount) * 100) / 100 : 0,
      activeCustomers: Number(kpi[0]?.active_customers) || 0,
      grossProfitPct: totalRev > 0 ? Math.round((totalGp / totalRev) * 10000) / 100 : 0,
      revenueTrend: revTrend.text,
      revenueTrendUp: revTrend.up,
      invoiceTrend: invTrend.text,
      invoiceTrendUp: invTrend.up,
      compareYear,
      previousYear: compareYear - 1,
      currentPeriod: `${compareYear}${periodSuffix}`,
      previousPeriod: `${compareYear - 1}${periodSuffix}`,
      currentRevenue,
      previousRevenue,
      currentInvoices,
      previousInvoices,
      monthlyRevenue: m.map((row: any) => ({
        month: row.month,
        revenue: Number(row.revenue) || 0,
        invoices: Number(row.invoices) || 0,
      })),
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
