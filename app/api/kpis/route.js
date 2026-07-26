import { neon } from '@neondatabase/serverless';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL);
    
    const result = await sql`
      SELECT 
        COUNT(DISTINCT h."ORDER#") as total_orders,
        COALESCE(SUM(CAST(d."NET.PRICE" AS NUMERIC)), 0) as total_revenue,
        COALESCE(SUM(CAST(d."GP.DOLLARS" AS NUMERIC)), 0) as total_gp,
        COALESCE(SUM(CAST(d."QTYORD" AS NUMERIC)), 0) as total_qty
      FROM "NTE_SO_H" h
      JOIN "NTE_SO_D" d ON h."ORDER#" = d."ORDER#"
    `;
    
    const row = result[0];
    const totalRevenue = Number(row.total_revenue) || 0;
    const totalGP = Number(row.total_gp) || 0;
    const avgOrderValue = row.total_orders > 0 ? totalRevenue / Number(row.total_orders) : 0;
    const gpPercent = totalRevenue > 0 ? (totalGP / totalRevenue) * 100 : 0;

    return NextResponse.json({
      totalOrders: Number(row.total_orders) || 0,
      totalRevenue: Math.round(totalRevenue * 100) / 100,
      avgOrderValue: Math.round(avgOrderValue * 100) / 100,
      grossProfitPercent: Math.round(gpPercent * 100) / 100,
      totalQty: Number(row.total_qty) || 0
    });
  } catch (error) {
    console.error('KPIs error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}