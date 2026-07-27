import { neon } from '@neondatabase/serverless';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const r = await sql`SELECT COUNT(DISTINCT "INVOICE#") as invoice_count, COALESCE(SUM("MDSE.AMT"),0) as total_revenue, COALESCE(SUM("GP$"),0) as total_gp, CASE WHEN COALESCE(SUM("MDSE.AMT"),0)>0 THEN ROUND(COALESCE(SUM("GP$"),0)/SUM("MDSE.AMT")*100,1) ELSE 0 END as gp_pct, COUNT(DISTINCT "CUST#") as active_customers FROM "NTE_INVOICE_H"`;
    const kpi = r[0];
    const m = await sql`SELECT TO_CHAR("INV.DATE"::date, 'YYYY-MM') as month, SUM("MDSE.AMT") as revenue FROM "NTE_INVOICE_H" WHERE "INV.DATE" IS NOT NULL GROUP BY TO_CHAR("INV.DATE"::date, 'YYYY-MM') ORDER BY month DESC LIMIT 12`;
    const invCount = Number(kpi.invoice_count) || 0;
    const totalRev = Number(kpi.total_revenue) || 0;
    return NextResponse.json({
      totalRevenue: totalRev,
      invoiceCount: invCount,
      avgInvoiceValue: invCount > 0 ? Math.round(totalRev / invCount * 100) / 100 : 0,
      activeCustomers: Number(kpi.active_customers) || 0,
      grossProfitPct: Number(kpi.gp_pct) || 0,
      monthlyRevenue: m.map((row: any) => ({ month: row.month, revenue: Number(row.revenue) || 0 }))
    });
  } catch(e: any) { return NextResponse.json({error: e.message},{status:500}); }
}
