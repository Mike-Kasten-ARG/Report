import { neon } from '@neondatabase/serverless';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);

    const result = await sql`
      SELECT
        COALESCE(NULLIF(TRIM(shipto_state), ''), 'Unknown') as state,
        COUNT(DISTINCT invoice_no) as invoice_count,
        COALESCE(SUM(mdse_amt), 0) as total_revenue,
        COALESCE(SUM(gp_dollar), 0) as total_gp
      FROM nte_invoice_h
      WHERE mdse_amt IS NOT NULL
      GROUP BY 1
      ORDER BY total_revenue DESC
      LIMIT 20
    `;

    const data = result.map((row: any) => ({
      state: row.state,
      invoiceCount: Number(row.invoice_count) || 0,
      totalRevenue: Math.round(Number(row.total_revenue) * 100) / 100,
      totalGP: Math.round(Number(row.total_gp) * 100) / 100,
    }));

    return NextResponse.json(data);
  } catch (error: any) {
    console.error('Geography error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
