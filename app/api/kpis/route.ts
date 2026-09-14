import { NextResponse } from "next/server";
import { getSql, parseYearMonth } from "../../lib/db";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const sql = getSql();
    const { startDate, endDate } = parseYearMonth(request);

    const kpi = await sql`
      SELECT
        COUNT(*) as invoice_count,
        COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric), 0) as mdse_amt,
        COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h.inv_amount), '[,[:space:]]', '', 'g'), '')::numeric), 0) as inv_amount,
        COUNT(DISTINCT NULLIF(TRIM(h.cust_num), '')) AS active_customers
      FROM public.nte_invoice_h h
      WHERE (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
    `;
    const gp = await sql`
      SELECT
        COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h.inv_net_gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric), 0) as total_gp
      FROM public.nte_invoice_h h
      WHERE (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
    `;
    const lines = await sql`
      SELECT
        COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric), 0) as line_ext
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#"
      WHERE (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
    `;
    const m = await sql`
      SELECT
        TO_CHAR(h.inv_date::date, 'YYYY-MM') as month,
        COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric), 0) as revenue
      FROM public.nte_invoice_h h
      WHERE h.inv_date IS NOT NULL AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
      GROUP BY TO_CHAR(h.inv_date::date, 'YYYY-MM')
      ORDER BY month DESC
    `;

    const totalRev = Number(kpi[0]?.mdse_amt) || 0;
    const invCount = Number(kpi[0]?.invoice_count) || 0;
    const totalGp = Number(gp[0]?.total_gp) || 0;
    return NextResponse.json({
      totalRevenue: totalRev,
      invoiceCount: invCount,
      avgInvoiceValue: invCount > 0 ? Math.round((totalRev / invCount) * 100) / 100 : 0,
      activeCustomers: Number(kpi[0]?.active_customers) || 0,
      grossProfitPct: totalRev > 0 ? Math.round((totalGp / totalRev) * 10000) / 100 : 0,
      revenueSource: {
        table: "nte_invoice_h",
        column: "mdse_amt",
        grain: "one row per invoice header",
      },
      comparisons: {
        mdse_amt: totalRev,
        inv_amount: Number(kpi[0]?.inv_amount) || 0,
        line_ext: Number(lines[0]?.line_ext) || 0,
      },
      monthlyRevenue: m.map((row: any) => ({ month: row.month, revenue: Number(row.revenue) || 0 })),
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
