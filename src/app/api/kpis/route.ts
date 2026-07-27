import { neon } from '@neondatabase/serverless';
import { NextResponse } from 'next/server';

export async function GET() {
  const sql = neon(process.env.DATABASE_URL!);
  const result = await sql`
    SELECT 
      COUNT(DISTINCT "INVOICE#") as total_invoices,
      SUM("INV.AMOUNT") as total_revenue,
      SUM("GP$") as total_gp,
      ROUND(SUM("GP$") / NULLIF(SUM("INV.AMOUNT"), 0) * 100, 1) as gp_pct,
      COUNT(DISTINCT "SLSMAN") as active_salesmen,
      COUNT(DISTINCT "CUST#") as active_customers
    FROM nte_invoice_h
  `;
  const row = result[0];
  return NextResponse.json({
    totalInvoices: Number(row.total_invoices) || 0,
    totalRevenue: Number(row.total_revenue) || 0,
    totalGP: Number(row.total_gp) || 0,
    gpPct: Number(row.gp_pct) || 0,
    activeSalesmen: Number(row.active_salesmen) || 0,
    activeCustomers: Number(row.active_customers) || 0,
  });
}
