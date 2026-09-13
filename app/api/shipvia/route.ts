import { NextResponse } from "next/server";
import { getSql, headerDateBounds, parseYearMonth } from "../../lib/db";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const sql = getSql();
    const { startDate, endDate } = parseYearMonth(request);
    const dateBounds = headerDateBounds(sql, startDate, endDate);

    const result = await sql`
      SELECT
        COALESCE(NULLIF(TRIM(h."SVIA.DESC"), ''), NULLIF(TRIM(h."SHPVIA"), ''), 'Unknown') as ship_via,
        SUM(NULLIF(REGEXP_REPLACE(TRIM(h."MSDE.AMT"), '[,[:space:]]', '', 'g'), '')::numeric) as total,
        COUNT(*) as count
      FROM public.nte_invoice_h h
      WHERE ${dateBounds}
      GROUP BY h."SVIA.DESC", h."SHPVIA"
      ORDER BY total DESC NULLS LAST
      LIMIT 20
    `;
    return NextResponse.json(
      result.map((r: any) => ({
        ship_via: r.ship_via || "Unknown",
        total: Number(r.total || 0),
        count: Number(r.count || 0),
      }))
    );
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
