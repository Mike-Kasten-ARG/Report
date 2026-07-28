import { neon } from '@neondatabase/serverless';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);

    const columns = await sql`
      SELECT column_name, data_type
      FROM information_schema.columns
      WHERE table_name IN ('nte_invoice_h', 'nte_invoice_d')
      ORDER BY table_name, ordinal_position
    `;

    const sample_h = await sql`SELECT * FROM nte_invoice_h LIMIT 1`;
    const count_h = await sql`SELECT COUNT(*) as cnt FROM nte_invoice_h`;
    const sum_mdse = await sql`SELECT SUM(mdse_amt) as total FROM nte_invoice_h`;

    return NextResponse.json({
      columns: columns,
      sample_header: sample_h[0] || null,
      header_count: count_h[0]?.cnt || 0,
      sum_mdse_amt: sum_mdse[0]?.total || 'column not found',
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
