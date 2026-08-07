import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const result = await sql`
      SELECT 
        "ORDER#",
        "PROD",
        "LINE.ITEM.WHSE",
        "TRNS.SVIA",
        SUM(CAST(NULLIF(regexp_replace("QTYORD", E'[, \t\n]', '', 'g'), '') AS numeric) * CAST(NULLIF(regexp_replace("NET.PRICE", E'[, \t\n]', '', 'g'), '') AS numeric)) as order_total,
        SUM(CAST(NULLIF(regexp_replace("QTYORD", E'[, \t\n]', '', 'g'), '') AS numeric)) as qty,
        MIN(loaded_at) as order_date
      FROM nte_so_d
      WHERE "QTYORD" IS NOT NULL
      GROUP BY "ORDER#", "PROD", "LINE.ITEM.WHSE", "TRNS.SVIA"
      ORDER BY order_date DESC NULLS LAST
      LIMIT 50
    `;
    return NextResponse.json(result.map((r: any) => ({
      orderNumber: r["ORDER#"],
      product: r["PROD"],
      warehouse: r["LINE.ITEM.WHSE"],
      shipVia: r["TRNS.SVIA"],
      orderTotal: Number(r.order_total || 0),
      quantity: Number(r.qty || 0),
      orderDate: r.order_date
    })));
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}