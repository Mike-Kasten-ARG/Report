import { NextResponse } from "next/server";
import { getSql, headerDateBounds, parseYearMonth } from "../../lib/db";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const sql = getSql();
    const { startDate, endDate } = parseYearMonth(request);
    const dateBounds = headerDateBounds(sql, startDate, endDate);

    const r = await sql`
      SELECT
        TO_CHAR(h."INV.DATE"::date, 'YYYY-MM') as month,
        SUM(NULLIF(REGEXP_REPLACE(TRIM(h."MDSE.AMT"), '[,[:space:]]', '', 'g'), '')::numeric) as revenue,
        COUNT(*) as orders
      FROM public.nte_invoice_h h
      WHERE h."INV.DATE" IS NOT NULL AND ${dateBounds}
      GROUP BY TO_CHAR(h."INV.DATE"::date, 'YYYY-MM')
      ORDER BY month DESC
      LIMIT 24
    `;
    return NextResponse.json(r);
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
