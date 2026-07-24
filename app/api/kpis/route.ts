import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";

const sql = neon(process.env.DATABASE_URL!);

export async function GET() {
  try {
    const result = await sql`
      SELECT 
        COUNT(DISTINCT "SalesOrder") as total_invoices,
        SUM(CAST("ShipQty" AS numeric)) as total_qty,
        SUM(CAST("ShipQty" AS numeric) * CAST("UnitPrice" AS numeric)) as total_revenue,
        AVG(CAST("UnitPrice" AS numeric)) as avg_unit_price,
        COUNT(DISTINCT "SoldTo") as unique_customers
      FROM nte_so_d
      WHERE "ShipQty" IS NOT NULL
    `;
    return NextResponse.json(result[0]);
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
