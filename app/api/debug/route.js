import { neon } from '@neondatabase/serverless';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL);
    
    const tables = ['NTE_SO_H', 'NTE_SO_D', 'NTE_INVOICE_H', 'NTE_INVOICE_D'];
    const result = {};
    
    for (const table of tables) {
      try {
        const cols = await sql(`SELECT column_name, data_type FROM information_schema.columns WHERE table_name = '${table}' ORDER BY ordinal_position`);
        const count = await sql(`SELECT COUNT(*) as count FROM "${table}"`);
        const sample = await sql(`SELECT * FROM "${table}" LIMIT 2`);
        result[table] = {
          columns: cols,
          rowCount: Number(count[0]?.count) || 0,
          sample: sample
        };
      } catch (e) {
        result[table] = { error: e.message };
      }
    }
    
    return NextResponse.json(result);
  } catch (error) {
    console.error('Debug error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}