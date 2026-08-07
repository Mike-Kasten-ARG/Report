import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    
    const topOrders = await sql`
      SELECT 
        "ORDER#" as order_id,
        SUM(CAST(NULLIF(regexp_replace("NET.PRICE", E'[, \t\n]', '', 'g'), '') AS numeric)) as amount
      FROM nte_so_d
      WHERE "ORDER#" IS NOT NULL
      GROUP BY "ORDER#"
      ORDER BY amount DESC
      LIMIT 20
    `;
    
    const monthly = await sql`
      SELECT 
        TO_CHAR(loaded_at, 'YYYY') as year,
        TO_CHAR(loaded_at, 'YYYY-MM') as month,
        SUM(CAST(NULLIF(regexp_replace("NET.PRICE", E'[, \t\n]', '', 'g'), '') AS numeric)) as revenue
      FROM nte_so_d
      WHERE loaded_at IS NOT NULL
      GROUP BY TO_CHAR(loaded_at, 'YYYY'), TO_CHAR(loaded_at, 'YYYY-MM')
      ORDER BY month
    `;
    
    const yearOverYear: any[] = [];
    const yearMap: Record<string, number> = {};
    monthly.forEach((m: any) => {
      if (!yearMap[m.year]) yearMap[m.year] = 0;
      yearMap[m.year] += Number(m.revenue || 0);
    });
    const years = Object.keys(yearMap).sort();
    years.forEach((y, i) => {
      const prev = i > 0 ? yearMap[years[i - 1]] : 0;
      const change = prev > 0 ? (((yearMap[y] - prev) / prev) * 100).toFixed(1) + "%" : "N/A";
      yearOverYear.push({ year: y, revenue: yearMap[y], change });
    });

    return NextResponse.json({
      topOrders: topOrders.map((o: any) => ({
        order: o.order_id,
        amount: Number(o.amount || 0)
      })),
      yearOverYear,
      monthlyRevenue: monthly.map((m: any) => ({
        month: m.month,
        revenue: Number(m.revenue || 0)
      }))
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
