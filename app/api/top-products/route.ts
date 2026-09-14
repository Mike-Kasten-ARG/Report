import { NextResponse } from "next/server";
import { getSql, parseYearMonth } from "../../lib/db";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const sql = getSql();
    const { startDate, endDate, salesman, branch } = parseYearMonth(request);

    const result = await sql`
      SELECT
        COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as product,
        COALESCE(NULLIF(TRIM(d."PROD.DESC"), ''), 'Unknown') as description,
        COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric), 0) as total,
        COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(d."ORIG.ORD.QTY"), '[,[:space:]]', '', 'g'), '')::numeric), 0) as quantity
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#"
      WHERE (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
      GROUP BY d."PROD", d."PROD.DESC"
      ORDER BY total DESC NULLS LAST
      LIMIT 10
    `;
    return NextResponse.json(
      result.map((r: any) => ({
        product: r.product,
        description: r.description,
        total: Number(r.total) || 0,
        quantity: Number(r.quantity) || 0,
      }))
    );
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
