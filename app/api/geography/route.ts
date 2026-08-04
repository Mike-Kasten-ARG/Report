import { neon } from '@neondatabase/serverless';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const result = await sql`
      SELECT
        COALESCE(NULLIF(TRIM("SHIPTO.STATE"), ''), 'Unknown') as state,
        SUM("MDSE.AMT") as total,
        COUNT("INVOICE#") as count,
        ROUND(SUM("MDSE.AMT") / COUNT("INVOICE#"), 2) as avg
      FROM public.nte_invoice_h
      WHERE "MDSE.AMT" IS NOT NULL AND "SHIPTO.STATE" IS NOT NULL
      GROUP BY "SHIPTO.STATE"
      ORDER BY total DESC
      LIMIT 20
    `;
    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
