import { NextResponse } from "next/server";
import { getSql, headerDateBounds, parseYearMonth } from "../../lib/db";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const sql = getSql();
    const { startDate, endDate } = parseYearMonth(request);
    const dateBounds = headerDateBounds(sql, startDate, endDate);

    const rows = await sql`
      SELECT
        COALESCE(SUM(CASE WHEN days_past_due <= 30 THEN amt ELSE 0 END), 0) as current_amt,
        COALESCE(SUM(CASE WHEN days_past_due BETWEEN 31 AND 60 THEN amt ELSE 0 END), 0) as d31_60,
        COALESCE(SUM(CASE WHEN days_past_due BETWEEN 61 AND 90 THEN amt ELSE 0 END), 0) as d61_90,
        COALESCE(SUM(CASE WHEN days_past_due > 90 THEN amt ELSE 0 END), 0) as d90_plus
      FROM (
        SELECT
          (CURRENT_DATE - h."DUE.DATE"::date) as days_past_due,
          NULLIF(REGEXP_REPLACE(TRIM(h."MSDE.AMT"), '[,[:space:]]', '', 'g'), '')::numeric as amt
        FROM public.nte_invoice_h h
        WHERE h."DUE.DATE" IS NOT NULL AND ${dateBounds}
      ) aging
    `;

    const r = rows[0] || {};
    return NextResponse.json({
      current: Number(r.current_amt) || 0,
      d31_60: Number(r.d31_60) || 0,
      d61_90: Number(r.d61_90) || 0,
      d90_plus: Number(r.d90_plus) || 0,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
