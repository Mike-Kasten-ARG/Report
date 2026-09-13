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
        COALESCE(NULLIF(TRIM(h.shipto_state), ''), 'Unknown') as state,
        SUM(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric) as total,
        COUNT(*) as count,
        ROUND(
          SUM(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric) / COUNT(*),
          2
        ) as avg
      FROM public.nte_invoice_h h
      WHERE h.mdse_amt IS NOT NULL AND ${dateBounds}
      GROUP BY h.shipto_state
      ORDER BY total DESC NULLS LAST
      LIMIT 50
    `;
    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
