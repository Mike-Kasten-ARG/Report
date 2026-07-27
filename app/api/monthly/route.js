import { neon } from '@neondatabase/serverless';
import { NextResponse } from 'next/server';
export const dynamic = 'force-dynamic';
export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL);
    const result = await sql`SELECT TO_CHAR(h."INV DATE", 'YYYY-MM') as month, COUNT(DISTINCT h."INVOICE") as invoice_count, COALESCE(SUM(CAST(d."LINE.EXT" AS NUMERIC)), 0) as total_revenue, COALESCE(SUM(CAST(d."LINE.GP$" AS NUMERIC)), 0) as total_gp FROM "NTE_INVOICE_H" h JOIN "NTE_INVOICE_D" d ON h."INVOICE" = d."INVOICE#" WHERE h."INV DATE" IS NOT NULL GROUP BY month ORDER BY month DESC LIMIT 12`;
    const data = result.map(row => ({ month: row.month, invoiceCount: Number(row.invoice_count) || 0, totalRevenue: Math.round(Number(row.total_revenue) * 100) / 100, totalGP: Math.round(Number(row.total_gp) * 100) / 100 }));
    return NextResponse.json(data);
  } catch (error) { console.error('Monthly error:', error); return NextResponse.json({ error: error.message }, { status: 500 }); }
}
