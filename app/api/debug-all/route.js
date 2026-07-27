import { neon } from '@neondatabase/serverless';
import { NextResponse } from 'next/server';
export const dynamic = 'force-dynamic';
export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL);
    const invH = await sql`SELECT COUNT(*) as cnt FROM "NTE_INVOICE_H"`;
    const invD = await sql`SELECT COUNT(*) as cnt FROM "NTE_INVOICE_D"`;
    const soH = await sql`SELECT COUNT(*) as cnt FROM "NTE_SO_H"`;
    const soD = await sql`SELECT COUNT(*) as cnt FROM "NTE_SO_D"`;
    const sample = await sql`SELECT * FROM "NTE_INVOICE_H" LIMIT 1`;
    return NextResponse.json({ tables: { NTE_INVOICE_H: Number(invH[0].cnt), NTE_INVOICE_D: Number(invD[0].cnt), NTE_SO_H: Number(soH[0].cnt), NTE_SO_D: Number(soD[0].cnt) }, sample_invoice_h: sample[0] });
  } catch (error) { return NextResponse.json({ error: error.message }, { status: 500 }); }
}
