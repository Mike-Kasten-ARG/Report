import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const result = await sql`
      SELECT 
        "TRNS.SVIA" as salesman,
        SUM(CAST("QTYORD" AS numeric) * CAST("NET.PRICE" AS numeric)) as total,
        COUNT(DISTINCT "ORDER#") as count,
        SUM(CAST("QTYORD" AS numeric)) as qty,
        CASE WHEN COUNT(DISTINCT "ORDER#") > 0 
          THEN SUM(CAST("QTYORD" AS numeric) * CAST("NET.PRICE" AS numeric)) / COUNT(DISTINCT "ORDER#")
          ELSE 0 END as avg
      FROM nte_so_d
      WHERE "QTYORD" IS NOT NULL
      GROUP BY "TRNS.SVIA"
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