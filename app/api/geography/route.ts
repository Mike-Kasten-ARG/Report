import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const result = await sql`
      SELECT 
        "LINE.ITEM.WHSE" as state,
        COUNT(DISTINCT "ORDER#") as count,
        SUM(CAST("QTYORD" AS numeric) * CAST("NET.PRICE" AS numeric)) as total,
        COUNT(DISTINCT "PROD") as product_count,
        CASE WHEN COUNT(DISTINCT "ORDER#") > 0 
          THEN SUM(CAST("QTYORD" AS numeric) * CAST("NET.PRICE" AS numeric)) / COUNT(DISTINCT "ORDER#")
          ELSE 0 END as avg
      FROM nte_so_d
      WHERE "LINE.ITEM.WHSE" IS NOT NULL AND "QTYORD" IS NOT NULL
      GROUP BY "LINE.ITEM.WHSE"
      ORDER BY total DESC NULLS LAST
      LIMIT 50
    `;
    return NextResponse.json(result.map((r: any) => ({
      state: r.state || "Unknown",
      total: Number(r.total || 0),
      count: Number(r.count || 0),
      avg: Number(r.avg || 0),
      productCount: Number(r.product_count || 0)
    })));
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}