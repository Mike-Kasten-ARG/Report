import { neon } from '@neondatabase/serverless';
import { NextResponse } from "next/server";

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const yearRaw = searchParams.get("year");
    const monthRaw = searchParams.get("month");

    const sql = neon(process.env.DATABASE_URL!);

    // Validate year/month inputs
    const yearParsed = yearRaw ? parseInt(yearRaw, 10) : NaN;
    const monthParsed = monthRaw ? parseInt(monthRaw, 10) : NaN;
    const validYear = Number.isInteger(yearParsed) && yearParsed >= 1900 && yearParsed <= 2100 ? yearParsed : null;
    const validMonth = Number.isInteger(monthParsed) && monthParsed >= 1 && monthParsed <= 12 ? monthParsed : null;

    const yearFrag = validYear ? sql`AND EXTRACT(YEAR FROM "INV_DATE"::date) = ${validYear}` : sql``;
    const monthFrag = validMonth ? sql`AND EXTRACT(MONTH FROM "INV_DATE"::date) = ${validMonth}` : sql``;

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
