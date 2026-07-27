import { neon } from '@neondatabase/serverless';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);

    const result = await sql`
      SELECT
        COALESCE(NULLIF(TRIM(slmn_name_full), ''), NULLIF(TRIM(slsman), ''), 'Unknown') as salesman,
        COUNT(DISTINCT invoice_no) as invoice_count,
        COALESCE(SUM(mdse_amt), 0) as total_revenue,
        COALESCE(SUM(gp_dollar), 0) as total_gp,
        CASE
          WHEN COALESCE(SUM(mdse_amt), 0) > 0
          THEN ROUND(COALESCE(SUM(gp_dollar), 0) / SUM(mdse_amt) * 100, 2)
          ELSE 0
        END as gp_pct
      FROM nte_invoice_h
      WHERE mdse_amt IS NOT NULL
      GROUP BY 1
      ORDER BY total_revenue DESC
      LIMIT 20
    `;

    const data = result.map((row: any) => ({
      salesman: row.salesman,
      invoiceCount: Number(row.invoice_count) || 0,
      totalRevenue: Math.round(Number(row.total_revenue) * 100) / 100,
      totalGP: Math.round(Number(row.total_gp) * 100) / 100,
      gpPct: Math.round(Number(row.gp_pct) * 100) / 100,
    }));

    return NextResponse.json(data);
  } catch (error: any) {
    console.error('Sales error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
