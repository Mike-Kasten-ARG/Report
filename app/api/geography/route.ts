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
        COALESCE(NULLIF(TRIM(h."SHIPTO.STATE"), ''), 'Unknown') as state,
        SUM(NULLIF(REGEXP_REPLACE(TRIM(h."MSDE.AMT"), '[,[:space:]]', '', 'g'), '')::numeric) as total,
        COUNT(*) as count,
        ROUND(
          SUM(NULLIF(REGEXP_REPLACE(TRIM(h."MSDE.AMT"), '[,[:space:]]', '', 'g'), '')::numeric) / COUNT(*),
          2
        ) as avg
      FROM public.nte_invoice_h h
      WHERE h."MSDE.AMT" IS NOT NULL AND ${dateBounds}
      GROUP BY h."SHIPTO.STATE"
      ORDER BY total DESC NULLS LAST
      LIMIT 50
    `;
    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
