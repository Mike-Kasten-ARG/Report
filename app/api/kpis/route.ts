import { neon } from '@neondatabase/serverless';
import { NextResponse } from "next/server";

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const r = await sql`SELECT COUNT(DISTINCT "INV#"::numeric) as invoice_count, COALESCE(SUM("MDSE.AMT"::numeric),0) as total_revenue, COUNT(DISTINCT "CUST#") as active_customers FROM "NTE_INVOICE_H"`;
    const kpi = r[0];
    const m = await sql`SELECT TO_CHAR("INV.DATE"::date, 'YYYY-MM') as month, COALESCE(SUM("MDSE.AMT"::numeric),0) as revenue FROM "NTE_INVOICE_H" WHERE "INV.DATE" IS NOT NULL GROUP BY TO_CHAR("INV.DATE"::date, 'YYYY-MM') ORDER BY month DESC`;
    const totalRev = Number(kpi.total_revenue) || 0;
    const invCount = Number(kpi.invoice_count) || 0;
    return NextResponse.json({
      totalRevenue: totalRev,
      invoiceCount: invCount,
      avgInvoiceValue: invCount > 0 ? Math.round(totalRev / invCount * 100) / 100 : 0,
      activeCustomers: Number(kpi.active_customers) || 0,
      grossProfitPct: 0,
      monthlyRevenue: m.map((row: any) => ({ month: row.month, revenue: Number(row.revenue) || 0 }))
    });
  } catch(e: any) { return NextResponse.json({error: e.message},{status:500}); }
}
