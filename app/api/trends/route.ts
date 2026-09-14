import { NextResponse } from "next/server";
import { getSql, parseYearMonth } from "../../lib/db";
import { yoyYearWindow } from "../../lib/years";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const sql = getSql();
    const { startDate, endDate, salesman, branch } = parseYearMonth(request);
    const yoyWindow = yoyYearWindow();
    const yoyStart = `${yoyWindow.startYear - 1}-01-01`;
    const yoyEnd = yoyWindow.endDate;

    const topOrders = await sql`
      SELECT
        COALESCE(NULLIF(TRIM(h.invoice_num), ''), 'Unknown') as order_id,
        SUM(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric) as amount
      FROM public.nte_invoice_h h
      WHERE h.invoice_num IS NOT NULL AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
      GROUP BY h.invoice_num
      ORDER BY amount DESC NULLS LAST
      LIMIT 10
    `;

    const bottomOrders = await sql`
      SELECT
        COALESCE(NULLIF(TRIM(h.invoice_num), ''), 'Unknown') as order_id,
        SUM(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric) as amount
      FROM public.nte_invoice_h h
      WHERE h.invoice_num IS NOT NULL AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
      GROUP BY h.invoice_num
      ORDER BY amount ASC NULLS LAST
      LIMIT 10
    `;

    const monthly = await sql`
      SELECT
        TO_CHAR(h.inv_date::date, 'YYYY') as year,
        TO_CHAR(h.inv_date::date, 'YYYY-MM') as month,
        SUM(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric) as revenue
      FROM public.nte_invoice_h h
      WHERE h.inv_date IS NOT NULL
        AND h.inv_date::date BETWEEN ${yoyStart}::date AND ${yoyEnd}::date
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
      GROUP BY TO_CHAR(h.inv_date::date, 'YYYY'), TO_CHAR(h.inv_date::date, 'YYYY-MM')
      ORDER BY month
    `;

    const yearMap: Record<string, number> = {};
    monthly.forEach((row: any) => {
      if (!yearMap[row.year]) yearMap[row.year] = 0;
      yearMap[row.year] += Number(row.revenue || 0);
    });
    const years = Object.keys(yearMap).sort();
    const displayYears = new Set(yoyWindow.years.map(String));
    const yearOverYear = years
      .filter((y) => displayYears.has(y))
      .map((y) => {
        const prevYear = String(Number(y) - 1);
        const prev = yearMap[prevYear] || 0;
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
