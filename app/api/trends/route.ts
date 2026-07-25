import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);

    // Top orders by revenue
    const topOrders = await sql`
      SELECT 
        "ORDER#" as "order",
        SUM(CAST("QTYORD" AS numeric) * CAST("PRICE" AS numeric)) as amount
      FROM nte_so_d
      WHERE "QTYORD" IS NOT NULL
      GROUP BY "ORDER#"
      ORDER BY amount DESC NULLS LAST
      LIMIT 20
    `;

    // Year over year by invoice year
    const yoy = await sql`
      SELECT 
        TO_CHAR(loaded_at, 'YYYY') as year,
        SUM(CAST("QTYORD" AS numeric) * CAST("PRICE" AS numeric)) as revenue
      FROM nte_so_d
      WHERE loaded_at IS NOT NULL AND "QTYORD" IS NOT NULL
      GROUP BY year
      ORDER BY year DESC
      LIMIT 5
    `;

    // Calculate YoY change
    const yoyWithChange = yoy.map((row: any, i: number) => {
      const current = Number(row.revenue || 0);
      const prev = i < yoy.length - 1 ? Number(yoy[i + 1].revenue || 0) : 0;
      const change = prev > 0 ? ((current - prev) / prev * 100).toFixed(1) + "%" : "N/A";
      return { year: row.year, revenue: current, change };
    });

    return NextResponse.json({
      topOrders: topOrders.map((r: any) => ({ order: r.order, amount: Number(r.amount || 0) })),
      yearOverYear: yoyWithChange
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
