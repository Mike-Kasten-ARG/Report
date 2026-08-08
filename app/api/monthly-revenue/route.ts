import { neon } from '@neondatabase/serverless';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const r = await sql`SELECT TO_CHAR(inv_date::date, 'YYYY-MM') as month, SUM(NULLIF(REPLACE(REPLACE(TRIM(inv_amount), ',', ''), ' ', ''), '')::numeric) as revenue, COUNT(DISTINCT invoice_num) as orders FROM public.nte_invoice_h WHERE inv_date IS NOT NULL GROUP BY TO_CHAR(inv_date::date, 'YYYY-MM') ORDER BY month DESC LIMIT 24`;
    return NextResponse.json(r);
  } catch(e: any) { return NextResponse.json({error: e.message},{status:500}); }
}
