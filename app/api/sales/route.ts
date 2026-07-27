import { neon } from '@neondatabase/serverless';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const result = await sql`
      SELECT 
        COALESCE(NULLIF(TRIM("SLMN.NAME.FULL"), ''), 'Unknown') as salesman,
        SUM("INV.AMOUNT") as total,
        COUNT("INVOICE#") as count,
        ROUND(SUM("INV.AMOUNT") / COUNT("INVOICE#"), 2) as avg
      FROM "NTE_INVOICE_H"
      WHERE "INV.AMOUNT" IS NOT NULL
      GROUP BY "SLMN.NAME.FULL"
      ORDER BY total DESC
      LIMIT 20
    `;
    return NextResponse.json(result);
  } catch (error: any) {
    console.error('Sales error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
