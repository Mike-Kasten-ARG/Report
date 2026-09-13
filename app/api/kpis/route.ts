import { NextResponse } from "next/server";
import { getSql, headerDateBounds, parseYearMonth } from "../../lib/db";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const sql = getSql();
    const { startDate, endDate } = parseYearMonth(request);
    const dateBounds = headerDateBounds(sql, startDate, endDate);

    const kpi = await sql`
      SELECT
        COUNT(*) as invoice_count,
        COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h."MSDE.AMT"), '[,[:space:]]', '', 'g'), '')::numeric), 0) as total_revenue,
        COUNT(DISTINCT NULLIF(TRIM(h."CUST#"), '')) AS active_customers
      FROM public.nte_invoice_h h
      WHERE ${dateBounds}
    `;
    const gp = await sql`
      SELECT
        COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h."INV.NET.GP$"), '[,[:space:]]', '', 'g'), '')::numeric), 0) as total_gp
      FROM public.nte_invoice_h h
      WHERE ${dateBounds}
    `;
    const m = await sql`
      SELECT
        TO_CHAR(h."INV.DATE"::date, 'YYYY-MM') as month,
        COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(h."MSDE.AMT"), '[,[:space:]]', '', 'g'), '')::numeric), 0) as revenue
      FROM public.nte_invoice_h h
      WHERE h."INV.DATE" IS NOT NULL AND ${dateBounds}
      GROUP BY TO_CHAR(h."INV.DATE"::date, 'YYYY-MM')
      ORDER BY month DESC
    `;

    const totalRev = Number(kpi[0]?.total_revenue) || 0;
    const invCount = Number(kpi[0]?.invoice_count) || 0;
    const totalGp = Number(gp[0]?.total_gp) || 0;
    return NextResponse.json({
      totalRevenue: totalRev,
      invoiceCount: invCount,
      avgInvoiceValue: invCount > 0 ? Math.round((totalRev / invCount) * 100) / 100 : 0,
      activeCustomers: Number(kpi[0]?.active_customers) || 0,
      grossProfitPct: totalRev > 0 ? Math.round((totalGp / totalRev) * 10000) / 100 : 0,
      monthlyRevenue: m.map((row: any) => ({ month: row.month, revenue: Number(row.revenue) || 0 })),
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
