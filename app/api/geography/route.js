import { neon } from '@neondatabase/serverless';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL);
    
    const result = await sql`
      SELECT 
        COALESCE(h."SHPSTATE", 'Unknown') as state,
        COUNT(DISTINCT h."ORDER#") as order_count,
        COALESCE(SUM(CAST(d."NET.PRICE" AS NUMERIC)), 0) as total_revenue
      FROM "NTE_SO_H" h
      JOIN "NTE_SO_D" d ON h."ORDER#" = d."ORDER#"
      GROUP BY h."SHPSTATE"
      ORDER BY total_revenue DESC
      LIMIT 20
    `;
    
    const data = result.map(row => ({
      state: row.state,
      orderCount: Number(row.order_count) || 0,
      totalRevenue: Math.round(Number(row.total_revenue) * 100) / 100
    }));

    return NextResponse.json(data);
  } catch (error) {
    console.error('Geography error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}