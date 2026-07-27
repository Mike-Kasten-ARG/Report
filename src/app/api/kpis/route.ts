import { neon } from '@neondatabase/serverless';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);

    const result = await sql`
      SELECT
        COUNT(DISTINCT invoice_no) as total_invoices,
        COALESCE(SUM(mdse_amt), 0) as total_revenue,
        COALESCE(SUM(gp_dollar), 0) as total_gp,
        CASE
          WHEN COALESCE(SUM(mdse_amt), 0) > 0
          THEN ROUND(COALESCE(SUM(gp_dollar), 0) / SUM(mdse_amt) * 100, 1)
          ELSE 0
        END as gp_pct,
        COUNT(DISTINCT COALESCE(NULLIF(TRIM(slmn_name_full), ''), NULLIF(TRIM(slsman), ''))) as active_salesmen,
        COUNT(DISTINCT cust_nm) as active_customers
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
  } catch (error: any) {
    console.error('KPIs error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
