import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const result = await sql`
      SELECT 
        "ShipState" as state,
        COUNT(DISTINCT "SalesOrder") as count,
        SUM(CAST("ShipQty" AS numeric) * CAST("UnitPrice" AS numeric)) as total,
        COUNT(DISTINCT "SoldTo") as customer_count,
        CASE WHEN COUNT(DISTINCT "SalesOrder") > 0 
          THEN SUM(CAST("ShipQty" AS numeric) * CAST("UnitPrice" AS numeric)) / COUNT(DISTINCT "SalesOrder")
          ELSE 0 END as avg
      FROM nte_so_d
      WHERE "ShipState" IS NOT NULL AND "ShipQty" IS NOT NULL
      GROUP BY "ShipState"
      ORDER BY total DESC NULLS LAST
      LIMIT 50
    `;
    return NextResponse.json(result.map((r: any) => ({
      state: r.state || "Unknown",
      total: Number(r.total || 0),
      count: Number(r.count || 0),
      avg: Number(r.avg || 0),
      customerCount: Number(r.customer_count || 0)
    })));
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}