import { neon } from '@neondatabase/serverless';
import { NextResponse } from "next/server";

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const yearRaw = searchParams.get("year");
    const monthRaw = searchParams.get("month");

    const sql = neon(process.env.DATABASE_URL!);

    // Validate year/month inputs
    const yearParsed = yearRaw ? parseInt(yearRaw, 10) : NaN;
    const monthParsed = monthRaw ? parseInt(monthRaw, 10) : NaN;
    const validYear = Number.isInteger(yearParsed) && yearParsed >= 1900 && yearParsed <= 2100 ? yearParsed : null;
    const validMonth = Number.isInteger(monthParsed) && monthParsed >= 1 && monthParsed <= 12 ? monthParsed : null;

    const yearFrag = validYear ? sql`EXTRACT(YEAR FROM "INV_DATE"::date) = ${validYear}` : null;
    const monthFrag = validMonth ? sql`EXTRACT(MONTH FROM "INV_DATE"::date) = ${validMonth}` : null;

    let dateFilter = sql``;
    if (yearFrag && monthFrag) {
      dateFilter = sql`WHERE ${yearFrag} AND ${monthFrag}`;
    } else if (yearFrag) {
      dateFilter = sql`WHERE ${yearFrag}`;
    } else if (monthFrag) {
      dateFilter = sql`WHERE ${monthFrag}`;
    }

    const kpi = await sql`SELECT COUNT(*) as invoice_count, COALESCE(SUM(NULLIF(REPLACE(REPLACE(TRIM(inv_amount), ',', ''), ' ', ''), '')::numeric),0) as total_revenue, COUNT(DISTINCT cust_num) AS active_customers FROM public.nte_invoice_h ${dateFilter}`;
    const gp = await sql`SELECT COALESCE(SUM(NULLIF(REPLACE(REPLACE(TRIM(gp_dollar), ',', ''), ' ', ''), '')::numeric),0) as total_gp FROM public.nte_invoice_h ${dateFilter}`;

    const yearMonth = validYear ? sql`AND EXTRACT(YEAR FROM "INV_DATE"::date) = ${validYear}` : sql``;
    const monthMonth = validMonth ? sql`AND EXTRACT(MONTH FROM "INV_DATE"::date) = ${validMonth}` : sql``;

    const m = await sql`SELECT TO_CHAR("INV_DATE"::date, 'YYYY-MM') as month, COALESCE(SUM(NULLIF(REPLACE(REPLACE(TRIM(inv_amount), ',', ''), ' ', ''), '')::numeric),0) as revenue FROM public.nte_invoice_h WHERE "INV_DATE" IS NOT NULL ${yearMonth} ${monthMonth} GROUP BY TO_CHAR("INV_DATE"::date, 'YYYY-MM') ORDER BY month DESC`;

    const totalRev = Number(kpi[0]?.total_revenue) || 0;
    const invCount = Number(kpi[0]?.invoice_count) || 0;
    const totalGp = Number(gp[0]?.total_gp) || 0;
    return NextResponse.json({
      totalRevenue: totalRev,
      invoiceCount: invCount,
      avgInvoiceValue: invCount > 0 ? Math.round(totalRev / invCount * 100) / 100 : 0,
      activeCustomers: Number(kpi[0]?.active_customers) || 0,
      grossProfitPct: totalRev > 0 ? Math.round(totalGp / totalRev * 10000) / 100 : 0,
      monthlyRevenue: m.map((row: any) => ({ month: row.month, revenue: Number(row.revenue) || 0 }))
    });
  } catch(e: any) { return NextResponse.json({error: e.message},{status:500}); }
}
