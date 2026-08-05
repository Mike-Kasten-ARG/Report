import { neon } from '@neondatabase/serverless';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const result = await sql`
      SELECT
        COALESCE(NULLIF(TRIM(shipto_state), ''), 'Unknown') as state,
        SUM(mdse_amt::numeric) as total,
        COUNT(invoice_num) as count,
        ROUND(SUM(mdse_amt::numeric) / COUNT(invoice_num), 2) as avg
      FROM public.nte_invoice_h
      WHERE mdse_amt IS NOT NULL AND shipto_state IS NOT NULL
      GROUP BY shipto_state
      ORDER BY total DESC
      LIMIT 20
    `;
    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
