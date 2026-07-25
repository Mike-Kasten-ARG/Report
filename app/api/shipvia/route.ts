import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const result = await sql`
      SELECT 
        "ShipVia" as ship_via,
        COUNT(DISTINCT "SalesOrder") as count,
        SUM(CAST("ShipQty" AS numeric) * CAST("UnitPrice" AS numeric)) as total,
        SUM(CAST("ShipQty" AS numeric)) as qty
      FROM nte_so_d
      WHERE "ShipVia" IS NOT NULL AND "ShipQty" IS NOT NULL
      GROUP BY "ShipVia"
      ORDER BY total DESC NULLS LAST
      LIMIT 10
    `;
    return NextResponse.json(result.map((r: any) => ({
      ship_via: r.ship_via || "Unknown",
      total: Number(r.total || 0),
      count: Number(r.count || 0),
      qty: Number(r.qty || 0)
    })));
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}