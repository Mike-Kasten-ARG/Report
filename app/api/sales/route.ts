import { neon } from '@neondatabase/serverless';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const result = await sql`
      SELECT
        COALESCE(NULLIF(TRIM("SLMN.NAME.FULL"), ''), 'Unknown') as salesman,
        SUM("MDSE.AMT") as total,
        COUNT("INVOICE#") as count,
        ROUND(SUM("MDSE.AMT") / COUNT("INVOICE#"), 2) as avg
      FROM public.nte_invoice_h
      WHERE "MDSE.AMT" IS NOT NULL
      GROUP BY "SLMN.NAME.FULL"
      ORDER BY total DESC
      LIMIT 20
    `;
    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
