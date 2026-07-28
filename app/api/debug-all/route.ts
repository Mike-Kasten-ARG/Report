import { neon } from '@neondatabase/serverless';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const columns = await sql`SELECT column_name, data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'NTE_INVOICE_H' ORDER BY ordinal_position`;
    const countResult = await sql`SELECT COUNT(*) as cnt FROM "NTE_INVOICE_H"`;
    const sample = await sql`SELECT * FROM "NTE_INVOICE_H" LIMIT 1`;
    const sumCheck = await sql`SELECT SUM("MDSE.AMT"::numeric) as mdse_total, COUNT(*) as row_count FROM "NTE_INVOICE_H"`;
    return NextResponse.json({ columns: columns, rowCount: countResult[0], sampleRow: sample[0], sumCheck: sumCheck[0] });
  } catch (err: any) {
    return NextResponse.json({ error: err.message, stack: err.stack }, { status: 500 });
  }
}