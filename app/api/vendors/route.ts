import { NextResponse } from 'next/server';
import { neon } from '@neondatabase/serverless';

export async function GET(request: Request) {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const { searchParams } = new URL(request.url);
    const sort = searchParams.get('sort') || 'top';
    const rawLimit = parseInt(searchParams.get('limit') || '20', 10);
    const limit = Math.max(1, Matg.min(isNaN(rawLimit) ? 20 : rawLimit, 100));

    const query = sort === 'bottom'
      ? `
          SELECT
            "VENDOR" as vendor,
            SUM(NULLIF(REGEXP_REPLACE(TRIM("LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric) as total,
            COUNT(*) as count,
            SUM(NULLIF(REGEXP_REPLACE(TRIM("ORIG.ORD.QTY"), '[,[:space:]]', '', 'g'), '')::numeric) as quantity
          FROM public.nte_invoice_d
          WHERE "VENDOR" IS NOT NULL
          GROUP BY "VENDOR"
          ORDER BY total ASC NULLS LAST
          LIMIT $1
        `
      : `
          SELECT
            "VENDOR" as vendor,
            SUM(NULLIF(REGEXP_REPLACE(TRIM("LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric) as total,
            COUNT(*) as count,
            SUM(NULLIF(REGEXP_REPLACE(TRIM("ORIG.ORD.QTY"), '[,[:space:]]', '', 'g'), '')::numeric) as quantity
          FROM public.nte_invoice_d
          WHERE "VENDOR" IS NOT NULL
          GROUP BY "VENDOR"
          ORDER BY total DESC NULLS LAST
          LIMIT $1
        `;

    const result = await sql.query(query, [limit]);
    return NextResponse.json(result.map((r: any) => ({
      vendor: r.vendor || 'Unknown',
      total: Number(r.total || 0),
      count: Number(r.count || 0),
      quantity: Number(r.quantity || 0)
    })));
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
