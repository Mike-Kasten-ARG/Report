import { NextResponse } from "next/server";
import { getSql, headerDateBounds, parseYearMonth } from "../../lib/db";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const sql = getSql();
    const { startDate, endDate } = parseYearMonth(request);
    const dateBounds = headerDateBounds(sql, startDate, endDate);

    const topOrders = await sql`
      SELECT
        COALESCE(NULLIF(TRIM(h."INVOICE#"), ''), 'Unknown') as order_id,
        SUM(NULLIF(REGEXP_REPLACE(TRIM(h."MDSE.AMT"), '[,[:space:]]', '', 'g'), '')::numeric) as amount
      FROM public.nte_invoice_h h
      WHERE h."INVOICE#" IS NOT NULL AND ${dateBounds}
      GROUP BY h."INVOICE#"
      ORDER BY amount DESC NULLS LAST
      LIMIT 10
    `;

    const bottomOrders = await sql`
      SELECT
        COALESCE(NULLIF(TRIM(h."INVOICE#"), ''), 'Unknown') as order_id,
        SUM(NULLIF(REGEXP_REPLACE(TRIM(h."MDSE.AMT"), '[,[:space:]]', '', 'g'), '')::numeric) as amount
      FROM public.nte_invoice_h h
      WHERE h."INVOICE#" IS NOT NULL AND ${dateBounds}
      GROUP BY h."INVOICE#"
      ORDER BY amount ASC NULLS LAST
      LIMIT 10
    `;

    const monthly = await sql`
      SELECT
        TO_CHAR(h."INV.DATE"::date, 'YYYY') as year,
        TO_CHAR(h."INV.DATE"::date, 'YYYY-MM') as month,
        SUM(NULLIF(REGEXP_REPLACE(TRIM(h."MDSE.AMT"), '[,[:space:]]', '', 'g'), '')::numeric) as revenue
      FROM public.nte_invoice_h h
      WHERE h."INV.DATE" IS NOT NULL AND ${dateBounds}
      GROUP BY TO_CHAR(h."INV.DATE"::date, 'YYYY'), TO_CHAR(h."INV.DATE"::date, 'YYYY-MM')
      ORDER BY month
    `;

    const yearMap: Record<string, number> = {};
    monthly.forEach((row: any) => {
      if (!yearMap[row.year]) yearMap[row.year] = 0;
      yearMap[row.year] += Number(row.revenue || 0);
    });
    const years = Object.keys(yearMap).sort();
    const yearOverYear = years.map((y, i) => {
      const prev = i > 0 ? yearMap[years[i - 1]] : 0;
      const change = prev > 0 ? (((yearMap[y] - prev) / prev) * 100).toFixed(1) + "%" : "N/A";
      return { year: y, revenue: yearMap[y], change };
    });

    return NextResponse.json({
      topOrders: topOrders.map((o: any) => ({
        order: o.order_id,
        amount: Number(o.amount || 0),
      })),
      bottomOrders: bottomOrders.map((o: any) => ({
        order: o.order_id,
        amount: Number(o.amount || 0),
      })),
      yearOverYear,
      monthlyRevenue: monthly.map((row: any) => ({
        month: row.month,
        revenue: Number(row.revenue || 0),
      })),
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
