import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";

const sql = neon(process.env.DATABASE_URL!);

export async function GET() {
  try {
    const result = await sql`
      SELECT 
        "SalesOrder",
        "SoldTo",
        "ShipToName",
        "ShipCity",
        "ShipState",
        "OrderDate",
        "ShipDate",
        SUM(CAST("ShipQty" AS numeric) * CAST("UnitPrice" AS numeric)) as order_total
      FROM nte_so_d
      WHERE "ShipQty" IS NOT NULL
      GROUP BY "SalesOrder", "SoldTo", "ShipToName", "ShipCity", "ShipState", "OrderDate", "ShipDate"
      ORDER BY "OrderDate" DESC NULLS LAST
      LIMIT 50
    `;
    return NextResponse.json(result);
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
