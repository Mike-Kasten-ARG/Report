import { neon } from '@neondatabase/serverless';
import { NextResponse } from "next/server";

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const kpi = await sql`SELECT COUNT(*) as invoice_count, COALESCE(SUM(NULLIF(REPLACE(REPLACE(TRIM(inv_amount), ',', ''), ' ', ''), '')::numeric),0) as total_revenue, COUNT(DISTINCT cust_num) AS active_customers FROM public.nte_invoice_h`;
    const gp = await sql`SELECT COALESCE(SUM(NULLIF(REPLACE(REPLACE(TRIM(gp_dollar), ',', ''), ' ', ''), '')::numeric),0) as total_gp FROM public.nte_invoice_h`;
    const m = await sql`SELECT TO_CHAR(inv_date::date, 'YYYY-MM') as month, COALESCE(SUM(NULLIF(REPLACE(REPLACE(TRIM(inv_amount), ',', ''), ' ', ''), '')::numeric),0) as revenue FROM public.nte_invoice_h WHERE inv_date IS NOT NULL GROUP BY TO_CHAR(inv_date::date, 'YYYY-MM') ORDER BY month DESC`;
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
