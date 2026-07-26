import { neon } from '@neondatabase/serverless';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL);
    
    const result = await sql`
      SELECT 
        TO_CHAR(TO_DATE(h."ORDDTE", 'YYYYMMDD'), 'YYYY-MM') as month,
        COUNT(DISTINCT h."ORDER#") as order_count,
        COALESCE(SUM(CAST(d."NET.PRICE" AS NUMERIC)), 0) as total_revenue,
        COALESCE(SUM(CAST(d."GP.DOLLARS" AS NUMERIC)), 0) as total_gp
      FROM "NTE_SO_H" h
      JOIN "NTE_SO_D" d ON h."ORDER#" = d."ORDER#"
      WHERE h."ORDDTE" IS NOT NULL AND h."ORDDTE" != ''
      GROUP BY month
      ORDER BY month DESC
      LIMIT 12
    `;
    
    const data = result.map(row => ({
      month: row.month,
      orderCount: Number(row.order_count) || 0,
      totalRevenue: Math.round(Number(row.total_revenue) * 100) / 100,
      totalGP: Math.round(Number(row.total_gp) * 100) / 100
    }));

    return NextResponse.json(data);
  } catch (error) {
    console.error('Monthly error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}