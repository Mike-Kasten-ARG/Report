import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    
    // Main KPIs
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
    
    // Monthly revenue (last 12 months)
    const monthly = await sql`
      SELECT 
        TO_CHAR(TO_DATE("InvoiceDate", 'MM/DD/YYYY'), 'YYYY-MM') as month,
        SUM(CAST("ShipQty" AS numeric) * CAST("UnitPrice" AS numeric)) as revenue
      FROM nte_so_d
      WHERE "InvoiceDate" IS NOT NULL AND "ShipQty" IS NOT NULL
      GROUP BY month
      ORDER BY month DESC
      LIMIT 12
    `;
    
    const row = result[0];
    const totalRevenue = Number(row?.total_revenue || 0);
    const totalInvoices = Number(row?.total_invoices || 0);
    
    return NextResponse.json({
      totalRevenue: totalRevenue,
      invoiceCount: totalInvoices,
      avgInvoiceValue: totalInvoices > 0 ? totalRevenue / totalInvoices : 0,
      activeCustomers: Number(row?.unique_customers || 0),
      grossProfitPct: 0,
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