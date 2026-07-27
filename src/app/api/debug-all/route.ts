import { NextResponse } from 'next/server';
import { neon } from '@neondatabase/serverless';

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    
    // Get ALL NTE_ table names and their columns from information_schema
    const columns = await sql(`
      SELECT table_name, column_name, data_type, ordinal_position
      FROM information_schema.columns
      WHERE table_schema = 'public'
      AND table_name LIKE 'nte_%'
      ORDER BY table_name, ordinal_position
    `);

    // Get row counts from each NTE_ table
    const tables = await sql(`
      SELECT tablename FROM pg_tables
      WHERE schemaname = 'public' AND tablename LIKE 'nte_%'
      ORDER BY tablename
    `);

    const counts: Record<string, number> = {};
    for (const t of tables) {
      try {
        const r = await sql(`SELECT count(*) as cnt FROM "${t.tablename}"`);
        counts[t.tablename] = Number(r[0]?.cnt ?? 0);
      } catch {
        counts[t.tablename] = -1;
      }
    }

    // Get 1 sample row from each NTE_ table
    const samples: Record<string, any> = {};
    for (const t of tables) {
      try {
        const r = await sql(`SELECT * FROM "${t.tablename}" LIMIT 1`);
        samples[t.tablename] = r[0] ?? null;
      } catch {
        samples[t.tablename] = null;
      }
    }

    return NextResponse.json({
      tables_found: tables.map(t => t.tablename),
      row_counts: counts,
      columns: columns,
      sample_rows: samples
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}