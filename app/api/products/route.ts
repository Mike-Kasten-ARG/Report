import { neon } from '@neondatabase/serverless';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const result = await sql`
      SELECT 
        COALESCE(NULLIF(TRIM("PROD.DESC"), ''), 'Unknown') as product,
        SUM("QTY") as quantity,
        SUM("LINE.EXT") as revenue,
        SUM("GP$") as gp
      FROM "NTE_INVOICE_D"
      WHERE "LINE.EXT" IS NOT NULL
      GROUP BY "PROD.DESC"
      ORDER BY revenue DESC
      LIMIT 20
    `;
    return NextResponse.json(result);
  } catch (error: any) {
    console.error('Products error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
