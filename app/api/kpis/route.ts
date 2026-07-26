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
        ROUND(AVG("NET.PRICE"::numeric), 2) as avg_invoice_value,
        COUNT(DISTINCT "TRNS.SVIA") as active_salesmen,
        CASE WHEN SUM("NET.PRICE"::numeric) > 0 
          THEN ROUND(COALESCE(SUM("GP.DOLLARS"::numeric), 0) / SUM("NET.PRICE"::numeric) * 100, 1)
          ELSE 0 END as gross_profit_pct
      FROM nte_so_d
    `;

    const monthly = await sql`
      SELECT 
        TO_CHAR(loaded_at, 'YYYY-MM') as month,
        SUM("NET.PRICE"::numeric) as revenue
      FROM nte_so_d
      WHERE loaded_at IS NOT NULL
      GROUP BY TO_CHAR(loaded_at, 'YYYY-MM')
      ORDER BY month DESC
      LIMIT 12
    `;

    return NextResponse.json({
      totalRevenue: Number(result[0]?.total_revenue || 0),
      invoiceCount: Number(result[0]?.invoice_count || 0),
      avgInvoiceValue: Number(result[0]?.avg_invoice_value || 0),
      activeCustomers: Number(result[0]?.active_salesmen || 0),
      grossProfitPct: Number(result[0]?.gross_profit_pct || 0),
      monthlyRevenue: monthly.map((m: any) => ({
        month: m.month,
        revenue: Number(m.revenue || 0)
      })).reverse()
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}