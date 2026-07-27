import { neon } from '@neondatabase/serverless';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL);
    
    const result = await sql`
      SELECT 
        d."PROD" as product,
        COALESCE(SUM(CAST(d."NET.PRICE" AS NUMERIC)), 0) as total_revenue,
        COALESCE(SUM(CAST(d."QTYORD" AS NUMERIC)), 0) as qty_sold,
        COALESCE(SUM(CAST(d."GP.DOLLARS" AS NUMERIC)), 0) as total_gp
      FROM "NTE_SO_H" h
      JOIN "NTE_SO_D" d ON h."ORDER#" = d."ORDER#"
      GROUP BY d."PROD"
      ORDER BY total_revenue DESC
      LIMIT 10
    `;
    
    const data = result.map(row => ({
      product: row.product,
      totalRevenue: Math.round(Number(row.total_revenue) * 100) / 100,
      qtySold: Number(row.qty_sold) || 0,
      gpPercent: Number(row.total_revenue) > 0 
        ? Math.round((Number(row.total_gp) / Number(row.total_revenue)) * 10000) / 100 
        : 0
    }));

    return NextResponse.json(data);
  } catch (error) {
    console.error('Top products error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}