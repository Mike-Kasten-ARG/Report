import { NextResponse } from "next/server";
import { getSql, parseYearMonth } from "../../lib/db";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const sql = getSql();
    const { searchParams } = new URL(request.url);
    const sort = searchParams.get("sort") || "top";
    const rawLimit = parseInt(searchParams.get("limit") || "20", 10);
    const limit = Math.max(1, Math.min(Number.isNaN(rawLimit) ? 20 : rawLimit, 100));
    const { startDate, endDate, salesman, branch } = parseYearMonth(request);

    const result =
      sort === "bottom"
        ? await sql`
            SELECT
              COALESCE(NULLIF(TRIM(d."MAIN.VNAME"), ''), NULLIF(TRIM(d."PRIMARY.VENDOR"), ''), 'Unknown') as vendor,
              COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric), 0) as total
            FROM public.nte_invoice_d d
            INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#"
            WHERE (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
            AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
            AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
            GROUP BY d."MAIN.VNAME", d."PRIMARY.VENDOR"
            ORDER BY total ASC NULLS LAST
            LIMIT ${limit}
          `
        : await sql`
            SELECT
              COALESCE(NULLIF(TRIM(d."MAIN.VNAME"), ''), NULLIF(TRIM(d."PRIMARY.VENDOR"), ''), 'Unknown') as vendor,
              COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric), 0) as total
            FROM public.nte_invoice_d d
            INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#"
            WHERE (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
            AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
            AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
            GROUP BY d."MAIN.VNAME", d."PRIMARY.VENDOR"
            ORDER BY total DESC NULLS LAST
            LIMIT ${limit}
          `;

    return NextResponse.json(result);
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
