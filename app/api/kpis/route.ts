import { neon } from '@neondatabase/serverless';
import { NextResponse } from 'next/server';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const result = await sql`
      SELECT 
        SUM("NET.PRICE"::numeric) as total_revenue,
        COUNT(DISTINCT "ORDER#") as invoice_count,
        AVG("NET.PRICE"::numeric) as avg_invoice_value,
        COUNT(DISTINCT "TRNS.SVIA") as active_salesmen,
        CASE WHEN SUM("NET.PRICE"::numeric) > 0 
          THEN ROUND(SUM("GP.DOLLARS"::numeric) / SUM("NET.PRICE"::numeric) * 100, 1) 
          ELSE 0 END as gross_profit_pct
      FROM nte_so_d
    `;
    return NextResponse.json({
      totalRevenue: Number(result[0]?.total_revenue || 0),
      invoiceCount: Number(result[0]?.invoice_count || 0),
      avgInvoiceValue: Number(result[0]?.avg_invoice_value || 0),
      activeCustomers: Number(result[0]?.active_salesmen || 0),
      grossProfitPct: Number(result[0]?.gross_profit_pct || 0)
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}