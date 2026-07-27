import { neon } from '@neondatabase/serverless';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);

    // Count rows in each table
    const invH = await sql`SELECT COUNT(*) as cnt FROM nte_invoice_h`;
    const invD = await sql`SELECT COUNT(*) as cnt FROM nte_invoice_d`;

    // Get column names for invoice header
    const invHCols = await sql`
      SELECT column_name, data_type
      FROM information_schema.columns
      WHERE table_name = 'nte_invoice_h'
      ORDER BY ordinal_position
    `;

    // Get column names for invoice detail
    const invDCols = await sql`
      SELECT column_name, data_type
      FROM information_schema.columns
      WHERE table_name = 'nte_invoice_d'
      ORDER BY ordinal_position
    `;

    // Sample rows from each table
    const sampleH = await sql`SELECT * FROM nte_invoice_h LIMIT 1`;
    const sampleD = await sql`SELECT * FROM nte_invoice_d LIMIT 1`;

    return NextResponse.json({
      tables: {
        nte_invoice_h: Number(invH[0]?.cnt) || 0,
        nte_invoice_d: Number(invD[0]?.cnt) || 0,
      },
      columns: {
        nte_invoice_h: invHCols.map((c: any) => ({ name: c.column_name, type: c.data_type })),
        nte_invoice_d: invDCols.map((c: any) => ({ name: c.column_name, type: c.data_type })),
      },
      samples: {
        nte_invoice_h: sampleH[0] || null,
        nte_invoice_d: sampleD[0] || null,
      },
      database_url_host: process.env.DATABASE_URL?.split('@')[1]?.split('/')[0] || 'unknown',
    });
  } catch (error: any) {
    console.error('Debug-all error:', error);
    return NextResponse.json({ error: error.message, stack: error.stack }, { status: 500 });
  }
}
