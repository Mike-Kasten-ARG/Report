import { neon } from '@neondatabase/serverless';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    
    const columns = await sql`
      SELECT table_name, column_name, data_type
      FROM information_schema.columns
      WHERE table_schema = 'public'
      AND table_name LIKE 'nte_%'
      ORDER BY table_name, ordinal_position
    `;

    const tables = await sql`
      SELECT tablename FROM pg_tables
      WHERE schemaname = 'public' AND tablename LIKE 'nte_%'
      ORDER BY tablename
    `;

    const counts: Record<string, number> = {};
    const samples: Record<string, any> = {};
    for (const t of tables) {
      try {
        const r = await sql`SELECT count(*) as cnt FROM ${sql(t.tablename)}`;
        counts[t.tablename] = Number(r[0]?.cnt ?? 0);
      } catch { counts[t.tablename] = -1; }
      try {
        const r = await sql`SELECT * FROM ${sql(t.tablename)} LIMIT 1`;
        samples[t.tablename] = r[0] ?? null;
      } catch { samples[t.tablename] = null; }
    }

    return NextResponse.json({
      tables: tables.map(t => t.tablename),
      counts,
      columns,
      samples
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
