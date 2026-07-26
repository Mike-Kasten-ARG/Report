import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const result = await sql`
      SELECT 
        COALESCE("TRNS.SVIA", 'Unknown') as salesman,
        SUM("NET.PRICE"::numeric) as total,
        COUNT(DISTINCT "ORDER#") as count,
        ROUND(AVG("NET.PRICE"::numeric), 2) as avg
      FROM nte_so_d
      WHERE "NET.PRICE" IS NOT NULL
      GROUP BY "TRNS.SVIA"
      ORDER BY SUM("NET.PRICE"::numeric) DESC NULLS LAST
      LIMIT 20
    `;
    return NextResponse.json(result.map((r: any) => ({
      salesman: r.salesman || "Unknown",
      total: Number(r.total || 0),
      count: Number(r.count || 0),
      avg: Number(r.avg || 0)
    })));
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}