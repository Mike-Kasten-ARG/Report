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
        d."INVOICE#",
        d."PROD",
        d."LINE.ITEM.WHSE",
        h.shpvia,
        SUM(NULLIF(REGEXP_REPLACE(TRIM(d."LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric) as order_total,
        SUM(NULLIF(REGEXP_REPLACE(TRIM(d."ORIG.ORD.QTY"), '[,[:space:]]', '', 'g'), '')::numeric) as qty,
        MIN(h.inv_date) as order_date
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#"
      WHERE ${dateBounds}
      GROUP BY d."INVOICE#", d."PROD", d."LINE.ITEM.WHSE", h.shpvia
      ORDER BY MIN(h.inv_date) DESC NULLS LAST
      LIMIT 50
    `;
    return NextResponse.json(
      result.map((r: any) => ({
        orderNumber: r["INVOICE#"],
        product: r["PROD"],
        warehouse: r["LINE.ITEM.WHSE"],
        shipVia: r.shpvia,
        orderTotal: Number(r.order_total || 0),
        quantity: Number(r.qty || 0),
        orderDate: r.order_date,
      }))
    );
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
