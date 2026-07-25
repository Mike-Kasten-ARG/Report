import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const result = await sql`
      SELECT 
        "Salesman" as salesman,
        SUM(CAST("ShipQty" AS numeric) * CAST("UnitPrice" AS numeric)) as total,
        COUNT(DISTINCT "SalesOrder") as count,
        SUM(CAST("ShipQty" AS numeric)) as qty,
        CASE WHEN COUNT(DISTINCT "SalesOrder") > 0 
          THEN SUM(CAST("ShipQty" AS numeric) * CAST("UnitPrice" AS numeric)) / COUNT(DISTINCT "SalesOrder")
          ELSE 0 END as avg
      FROM nte_so_d
      WHERE "ShipQty" IS NOT NULL
      GROUP BY "Salesman"
      ORDER BY total DESC NULLS LAST
      LIMIT 20
    `;
    return NextResponse.json(result.map((r: any) => ({
      salesman: r.salesman || "Unknown",
      total: Number(r.total || 0),
      count: Number(r.count || 0),
      qty: Number(r.qty || 0),
      avg: Number(r.avg || 0)
    })));
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}