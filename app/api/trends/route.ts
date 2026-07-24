import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";

const sql = neon(process.env.DATABASE_URL!);

export async function GET() {
  try {
    const result = await sql`
      SELECT 
        TO_CHAR(TO_DATE("InvoiceDate", 'MM/DD/YYYY'), 'YYYY-MM') as month,
        SUM(CAST("ShipQty" AS numeric) * CAST("UnitPrice" AS numeric)) as revenue,
        COUNT(DISTINCT "SalesOrder") as invoice_count,
        SUM(CAST("ShipQty" AS numeric)) as total_qty
      FROM nte_so_d
      WHERE "InvoiceDate" IS NOT NULL AND "ShipQty" IS NOT NULL
      GROUP BY month
      ORDER BY month DESC
      LIMIT 24
    `;
    return NextResponse.json(result);
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
