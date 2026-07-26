import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);

    const result = await sql`
      SELECT 
        COUNT(DISTINCT "ORDER#") as total_invoices,
        SUM(CAST("QTYORD" AS numeric)) as total_qty,
        SUM(CAST("QTYORD" AS numeric) * CAST("NET.PRICE" AS numeric)) as total_revenue,
        AVG(CAST("NET.PRICE" AS numeric)) as avg_unit_price,
        COUNT(DISTINCT "PROD") as unique_products,
        COUNT(DISTINCT "TRNS.SVIA") as unique_salesmen,
        SUM(CAST("GP.DOLLARS" AS numeric)) as total_gp
      FROM nte_so_d
      WHERE "QTYORD" IS NOT NULL
    `;

    const monthly = await sql`
      SELECT 
        TO_CHAR(loaded_at, 'YYYY-MM') as month,
        SUM(CAST("QTYORD" AS numeric) * CAST("NET.PRICE" AS numeric)) as revenue
      FROM nte_so_d
      WHERE loaded_at IS NOT NULL AND "QTYORD" IS NOT NULL
      GROUP BY TO_CHAR(loaded_at, 'YYYY-MM')
      ORDER BY month DESC
      LIMIT 12
    `;

    const row = result[0];
    const totalRevenue = Number(row?.total_revenue || 0);
    const totalInvoices = Number(row?.total_invoices || 0);
    const totalGP = Number(row?.total_gp || 0);
    const grossProfitPct = totalRevenue > 0 ? Math.round((totalGP / totalRevenue) * 10000) / 100 : 0;

    return NextResponse.json({
      totalRevenue: totalRevenue,
      invoiceCount: totalInvoices,
      avgInvoiceValue: totalInvoices > 0 ? totalRevenue / totalInvoices : 0,
      activeCustomers: Number(row?.unique_products || 0),
      grossProfitPct: grossProfitPct,
      totalQty: Number(row?.total_qty || 0),
      monthlyRevenue: monthly.map((m: any) => ({ month: m.month, revenue: Number(m.revenue || 0) })),
      revenueTrend: "",
      revenueTrendUp: true,
      invoiceTrend: "",
      invoiceTrendUp: true
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}