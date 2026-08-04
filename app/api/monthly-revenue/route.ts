import { neon } from '@neondatabase/serverless';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const r = await sql`SELECT TO_CHAR("INV.DATE"::date, 'YYYY-MM') as month, SUM("MDSE.AMT") as revenue, COUNT(DISTINCT "INVOICE#") as orders FROM public.nte_invoice_h WHERE "INV.DATE" IS NOT NULL GROUP BY TO_CHAR("INV.DATE"::date, 'YYYY-MM') ORDER BY month DESC LIMIT 24`;
    return NextResponse.json(r);
  } catch(e: any) { return NextResponse.json({error: e.message},{status:500}); }
}
