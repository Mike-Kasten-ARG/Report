import { neon } from '@neondatabase/serverless';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL);
    
    const result = await sql`
      SELECT 
        COALESCE(h."SLSMAN", 'Unknown') as salesman,
        COUNT(DISTINCT h."ORDER#") as order_count,
        COALESCE(SUM(CAST(d."NET.PRICE" AS NUMERIC)), 0) as total_revenue,
        COALESCE(SUM(CAST(d."GP.DOLLARS" AS NUMERIC)), 0) as total_gp,
        COALESCE(SUM(CAST(d."QTYORD" AS NUMERIC)), 0) as total_qty
      FROM "NTE_SO_H" h
      JOIN "NTE_SO_D" d ON h."ORDER#" = d."ORDER#"
      GROUP BY h."SLSMAN"
      ORDER BY total_revenue DESC
      LIMIT 20
    `;
    
    const data = result.map(row => ({
      salesman: row.salesman,
      orderCount: Number(row.order_count) || 0,
      totalRevenue: Math.round(Number(row.total_revenue) * 100) / 100,
      totalGP: Math.round(Number(row.total_gp) * 100) / 100,
      totalQty: Number(row.total_qty) || 0,
      avgGP: Number(row.total_revenue) > 0 
        ? Math.round((Number(row.total_gp) / Number(row.total_revenue)) * 10000) / 100 
        : 0
    }));

    return NextResponse.json(data);
  } catch (error) {
    console.error('Sales error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}