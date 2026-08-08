import { neon } from '@neondatabase/serverless';
import { NextResponse } from "next/server";

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const result = await sql`
      SELECT 
        COALESCE(NULLIF(TRIM("PROD.DESC"), ''), 'Unknown') as product,
        COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM("LINE.EXT"), '[,[:space:]]', '', 'g'), '')::numeric), 0) as total,
        COALESCE(SUM(NULLIF(REGEXP_REPLACE(TRIM("ORIG.ORD.QTY"), '[,[:space:]]', '', 'g'), '')::numeric), 0) as quantity
      FROM public.nte_invoice_d
      WHERE "LINE.EXT" IS NOT NULL
      GROUP BY "PROD.DESC"
      ORDER BY total DESC
      LIMIT 10
    `;
    return NextResponse.json(result.map((r: any) => ({
      product: r.product,
      total: Number(r.total) || 0,
      quantity: Number(r.quantity) || 0
    })));
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
