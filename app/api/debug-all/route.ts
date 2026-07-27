import { neon } from '@neondatabase/serverless';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);

    // Row counts
    const hCount = await sql`SELECT COUNT(*) as cnt FROM "NTE_INVOICE_H"`;
    const dCount = await sql`SELECT COUNT(*) as cnt FROM "NTE_INVOICE_D"`;

    // Distinct invoices in header
    const hDistinct = await sql`SELECT COUNT(DISTINCT "INVOICE#") as cnt FROM "NTE_INVOICE_H"`;

    // Column names
    const hCols = await sql`SELECT column_name, data_type FROM information_schema.columns WHERE table_schema = 'public' AND lower(table_name) = 'nte_invoice_h' ORDER BY ordinal_position`;
    const dCols = await sql`SELECT column_name, data_type FROM information_schema.columns WHERE table_schema = 'public' AND lower(table_name) = 'nte_invoice_d' ORDER BY ordinal_position`;

    // Sum checks
    const sums = await sql`SELECT SUM("MDSE.AMT") as sum_mdse, SUM("INV.AMOUNT") as sum_inv_amt, SUM("GP$") as sum_gp FROM "NTE_INVOICE_H"`;

    // Sample row
    const sample = await sql`SELECT * FROM "NTE_INVOICE_H" LIMIT 1`;

    return NextResponse.json({
      row_counts: {
        nte_invoice_h: Number(hCount[0]?.cnt) || 0,
        nte_invoice_d: Number(dCount[0]?.cnt) || 0,
        distinct_invoices_in_header: Number(hDistinct[0]?.cnt) || 0
      },
      sums: sums[0] || null,
      columns: {
        nte_invoice_h: hCols.map((c: any) => `${c.column_name} (${c.data_type})`),
        nte_invoice_d: dCols.map((c: any) => `${c.column_name} (${c.data_type})`)
      },
      sample_header_row: sample[0] || null
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}