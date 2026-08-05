import { neon } from '@neondatabase/serverless';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const { searchParams } = new URL(request.url);
    const sort = searchParams.get('sort') || 'top';
    const limit = parseInt(searchParams.get('limit') || '20');
    const orderDir = sort === 'bottom' ? 'ASC' : 'DESC';

    const result = await sql`
      SELECT
        COALESCE(NULLIF(TRIM("PROD.DESC"), ''), 'Unknown') as product,
        SUM("LINE.EXT"::numeric) as total,
        SUM("QTY"::numeric) as quantity
      FROM public.nte_invoice_d
      WHERE "LINE.EXT" IS NOT NULL
      GROUP BY "PROD.DESC"
      ORDER BY total ${orderDir} NULLS LAST
      LIMIT ${limit}
    `;
    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
