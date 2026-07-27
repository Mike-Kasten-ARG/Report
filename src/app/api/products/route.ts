import { neon } from '@neondatabase/serverless';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);

    const result = await sql`
      SELECT
        COALESCE(NULLIF(TRIM(prod_desc), ''), 'Unknown') as product,
        COALESCE(SUM(line_ext), 0) as total_revenue,
        COALESCE(SUM(qty), 0) as quantity,
        COALESCE(SUM(gp_dollar), 0) as total_gp,
        CASE
          WHEN COALESCE(SUM(line_ext), 0) > 0
          THEN ROUND(COALESCE(SUM(gp_dollar), 0) / SUM(line_ext) * 100, 2)
          ELSE 0
        END as gp_pct
      FROM nte_invoice_d
      WHERE line_ext IS NOT NULL
      GROUP BY 1
      ORDER BY total_revenue DESC
      LIMIT 20
    `;

    const data = result.map((row: any) => ({
      product: row.product,
      totalRevenue: Math.round(Number(row.total_revenue) * 100) / 100,
      quantity: Number(row.quantity) || 0,
      totalGP: Math.round(Number(row.total_gp) * 100) / 100,
      gpPct: Math.round(Number(row.gp_pct) * 100) / 100,
    }));

    return NextResponse.json(data);
  } catch (error: any) {
    console.error('Products error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
