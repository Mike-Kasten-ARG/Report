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
            COALESCE(NULLIF(TRIM("MAIN.VNAME"), ''), 'Unknown') as vendor,
            COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM("ORIG.ORD.QTY"), '[,[:space:]]', '', 'g'), '')::numeric), 0) as total
          FROM public.nte_invoice_d
          WHERE "MAIN.VNAME" IS NOT NULL
          GROUP BY "MAIN.VNAME"
          ORDER BY total ASC NULLS LAST
          LIMIT $1
        `
      : `
          SELECT
            COALESCE(NULLIF(TRIM("MAIN.VNAME"), ''), 'Unknown') as vendor,
            COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM("ORIG.ORD.QTY"), '[,[:space:]]', '', 'g'), '')::numeric), 0) as total
          FROM public.nte_invoice_d
          WHERE "MAIN.VNAME" IS NOT NULL
          GROUP BY "MAIN.VNAME"
          ORDER BY total DESC NULLS LAST
          LIMIT $1
        `;

    const result = await sql(query, [limit]);
    return NextResponse.json(result);
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
