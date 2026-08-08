import { neon } from '@neondatabase/serverless';
import { NextResponse } from "next/server";

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const result = await sql`
      SELECT 
        COALESCE(NULLIF(TRIM(shipto_state), ''), 'Unknown') as state,
        SUM(NULLIF(REPLACE(REPLACE(TRIM(inv_amount), ',', ''), ' ', ''), '')::numeric) as total,
        COUNT(invoice_num) as count,
        ROUND(SUM(NULLIF(REPLACE(REPLACE(TRIM(inv_amount), ',', ''), ' ', ''), '')::numeric) / COUNT(invoice_num), 2) as avg
      FROM public.nte_invoice_h
      WHERE inv_amount IS NOT NULL AND shipto_state IS NOT NULL
      GROUP BY shipto_state
      ORDER BY total DESC
      LIMIT 20
    `;
    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
