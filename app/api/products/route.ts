import { neon } from '@neondatabase/serverless';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const { searchParams } = new URL(request.url);
    const sort = searchParams.get('sort') || 'top';
    const rawLimit = parseInt(searchParams.get('limit') || '20', 10);
    const limit = Math.max(1, Math.min(isNaN(rawLimit) ? 20 : rawLimit, 100));

    const query = sort === 'bottom'
      ? `
          SELECT
            COALESCE(NULLIF(TRIM("PROD"), ''), 'Unknown') as product,
            COALESCE(NULLIF(TRIM("PROD.DESC"), ''), 'Unknown') as description,
            SUM(NULLIF(REGEXP_REPLACE(TRIM("ORIG.ORD.QTY"), '[,[:space:]]', '', 'g'), '')::numeric) as quantity
          FROM public.nte_invoice_d
          WHERE "ORIG.ORD.QTY" IS NOT NULL
          GROUP BY "PROD", "PROD.DESC"
          ORDER BY quantity ASC NULLS LAST
          LIMIT $1
        `
      : `
          SELECT
            COALESCE(NULLIF(TRIM("PROD"), ''), 'Unknown') as product,
            COALESCE(NULLIF(TRIM("PROD.DESC"), ''), 'Unknown') as description,
            SUM(NULLIF(REGEXP_REPLACE(TRIM("ORIG.ORD.QTY"), '[,[:space:]]', '', 'g'), '')::numeric) as quantity
          FROM public.nte_invoice_d
          WHERE "ORIG.ORD.QTY" IS NOT NULL
          GROUP BY "PROD", "PROD.DESC"
          ORDER BY quantity DESC NULLS LAST
          LIMIT $1
        `;

    const result = await sql(query, [limit]);
    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
