import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";

export async function GET(request: Request) {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const { searchParams } = new URL(request.url);
    const sort = searchParams.get("sort") || "top";
    const limit = parseInt(searchParams.get("limit") || "20");
    
    const orderDir = sort === "bottom" ? "ASC" : "DESC";
    
    const result = await sql`
      SELECT 
        "ProductLine" as product,
        SUM(CAST("ShipQty" AS numeric) * CAST("UnitPrice" AS numeric)) as total,
        COUNT(DISTINCT "ProductCode") as count,
        SUM(CAST("ShipQty" AS numeric)) as quantity
      FROM nte_so_d
      WHERE "ShipQty" IS NOT NULL
      GROUP BY "ProductLine"
      ORDER BY total ${orderDir} NULLS LAST
      LIMIT ${limit}
    `;
    return NextResponse.json(result.map((r: any) => ({
      product: r.product || "Unknown",
      total: Number(r.total || 0),
      count: Number(r.count || 0),
      quantity: Number(r.quantity || 0)
    })));
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}