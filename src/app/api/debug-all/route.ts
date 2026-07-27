import { neon } from '@neondatabase/serverless';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    
    // Get column names for invoice header
    const invHCols = await sql`SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'nte_invoice_h' ORDER BY ordinal_position`;
    
    // Get column names for invoice detail
    const invDCols = await sql`SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'nte_invoice_d' ORDER BY ordinal_position`;
    
    // Count rows
    const invHCount = await sql`SELECT COUNT(*) as cnt FROM nte_invoice_h`;
    const invDCount = await sql`SELECT COUNT(*) as cnt FROM nte_invoice_d`;
    
    // Sample row from header
    const sampleH = await sql`SELECT * FROM nte_invoice_h LIMIT 1`;
    
    return NextResponse.json({
      tables: {
        nte_invoice_h: Number(invHCount[0]?.cnt) || 0,
        nte_invoice_d: Number(invDCount[0]?.cnt) || 0
      },
      columns: {
        nte_invoice_h: invHCols.map((c: any) => c.column_name),
        nte_invoice_d: invDCols.map((c: any) => c.column_name)
      },
      sample_row: sampleH[0] || null
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}