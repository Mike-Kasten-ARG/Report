import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";

const sql = neon(process.env.DATABASE_URL!);

export async function GET() {
  try {
    const result = await sql`
      SELECT 
        "ORDER#",
        "PROD",
        "ShipToName",
        "ShipCity",
        "LINE.ITEM.WHSE",
        "OrderDate",
        "ShipDate",
        SUM(CAST("QTYORD" AS numeric) * CAST("PRICE" AS numeric)) as order_total
      FROM nte_so_d
      WHERE "QTYORD" IS NOT NULL
      GROUP BY "ORDER#", "PROD", "ShipToName", "ShipCity", "LINE.ITEM.WHSE", "OrderDate", "ShipDate"
      ORDER BY "OrderDate" DESC NULLS LAST
      LIMIT 50
    `;
    return NextResponse.json(result);
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
