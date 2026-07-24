import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";

const sql = neon(process.env.DATABASE_URL!);

export async function GET() {
  try {
    const result = await sql`
      SELECT 
        "ShipState",
        COUNT(DISTINCT "SalesOrder") as invoice_count,
        SUM(CAST("ShipQty" AS numeric) * CAST("UnitPrice" AS numeric)) as total_revenue,
        COUNT(DISTINCT "SoldTo") as customer_count
      FROM nte_so_d
      WHERE "ShipState" IS NOT NULL AND "ShipQty" IS NOT NULL
      GROUP BY "ShipState"
      ORDER BY total_revenue DESC NULLS LAST
      LIMIT 50
    `;
    return NextResponse.json(result);
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
