import { neon } from '@neondatabase/serverless';

export async function GET() {
  const sql = neon(process.env.DATABASE_URL);
  
  try {
    const tables = await sql`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name IN ('nte_so_h', 'nte_so_d', 'nte_invoice_h', 'nte_invoice_d') ORDER BY table_name`;
    
    const results = {};
    
    for (const t of tables) {
      const cols = await sql`SELECT column_name, data_type FROM information_schema.columns WHERE table_name = ${t.table_name} ORDER BY ordinal_position`;
      const count = await sql`SELECT count(*) as cnt FROM ${sql(t.table_name)}`;
      const sample = await sql`SELECT * FROM ${sql(t.table_name)} LIMIT 2`;
      results[t.table_name] = { columns: cols, row_count: count[0].cnt, sample };
    }
    
    return Response.json({ status: 'ok', tables: results });
  } catch (e) {
    return Response.json({ error: e.message });
  }
}
