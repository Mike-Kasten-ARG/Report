import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const result = await sql`
      SELECT 
        "TRNS.SVIA" as ship_via,
        SUM(CAST(NULLIF(regexp_replace("NET.PRICE", E'[, \t\n]', '', 'g'), '') AS numeric)) as total,
        COUNT(DISTINCT "ORDER#") as count
      FROM nte_so_d
      WHERE "TRNS.SVIA" IS NOT NULL
      GROUP BY "TRNS.SVIA"
      ORDER BY total DESC NULLS LAST
      LIMIT 20
    `;
    return NextResponse.json(result.map((r: any) => ({
      ship_via: r.ship_via || "Unknown",
      total: Number(r.total || 0),
      count: Number(r.count || 0)
    })));
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
