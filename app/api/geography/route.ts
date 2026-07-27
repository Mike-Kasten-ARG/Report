import { neon } from '@neondatabase/serverless';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const result = await sql`
      SELECT 
        COALESCE(NULLIF(TRIM("SHIPTO.STATE"), ''), 'Unknown') as state,
        SUM("INV.AMOUNT") as revenue,
        COUNT("INVOICE#") as orders
      FROM "NTE_INVOICE_H"
      WHERE "INV.AMOUNT" IS NOT NULL AND "SHIPTO.STATE" IS NOT NULL
      GROUP BY "SHIPTO.STATE"
      ORDER BY revenue DESC
      LIMIT 20
    `;
    return NextResponse.json(result);
  } catch (error: any) {
    console.error('Geography error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
