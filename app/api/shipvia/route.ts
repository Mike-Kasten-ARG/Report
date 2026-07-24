import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";

const sql = neon(process.env.DATABASE_URL!);

export async function GET() {
  try {
    const result = await sql`
      SELECT 
        "ShipVia",
        COUNT(DISTINCT "SalesOrder") as invoice_count,
        SUM(CAST("ShipQty" AS numeric) * CAST("UnitPrice" AS numeric)) as total_revenue,
        SUM(CAST("ShipQty" AS numeric)) as total_qty
      FROM nte_so_d
      WHERE "ShipVia" IS NOT NULL AND "ShipQty" IS NOT NULL
      GROUP BY "ShipVia"
      ORDER BY total_revenue DESC NULLS LAST
      LIMIT 10
    `;
    return NextResponse.json(result);
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
