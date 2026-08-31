import { neon } from '@neondatabase/serverless';
import { NextResponse } from "next/server";

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const year = searchParams.get("year");
    const month = searchParams.get("month");

    const sql = neon(process.env.DATABASE_URL!);

    const yearFrag = year ? sql`AND EXTRACT(YEAR FROM "INV_DATE"::date) = ${parseInt(year)}` : sql``;
    const monthFrag = month ? sql`AND EXTRACT(MONTH FROM "INV_DATE"::date) = ${parseInt(month)}` : sql``;

    const result = await sql`
      SELECT 
        COALESCE(NULLIF(TRIM(slmn_name_full), ''), 'Unknown') as salesman,
        SUM(NULLIF(REPLACE(REPLACE(TRIM(inv_amount), ',', ''), ' ', ''), '')::numeric) as total,
        COUNT(*) as count,
        ROUND(SUM(NULLIF(REPLACE(REPLACE(TRIM(inv_amount), ',', ''), ' ', ''), '')::numeric) / COUNT(*), 2) as avg
      FROM public.nte_invoice_h
      WHERE inv_amount IS NOT NULL
      ${yearFrag}
      ${monthFrag}
      GROUP BY slmn_name_full
      ORDER BY total DESC
      LIMIT 20
    `;
    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
