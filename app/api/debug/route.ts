import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    
    // Check connection
    const connTest = await sql`SELECT 1 as connected`;
    
    // List all public tables
    const tables = await sql`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`;
    
    // Check if nte_so_d exists
    const tableExists = await sql`SELECT EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'nte_so_d') as exists`;
    
    // If nte_so_d exists, get columns and row count
    let columns: any[] = [];
    let rowCount = 0;
    let sampleData: any[] = [];
    
    if (tableExists[0]?.exists) {
      columns = await sql`SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'nte_so_d' ORDER BY ordinal_position`;
      const countResult = await sql`SELECT count(*) as cnt FROM nte_so_d`;
      rowCount = Number(countResult[0]?.cnt || 0);
      if (rowCount > 0) {
        sampleData = await sql`SELECT * FROM nte_so_d LIMIT 2`;
      }
    }
    
    return NextResponse.json({
      connection: connTest[0],
      tables: tables.map((t: any) => t.tablename),
      nte_so_d_exists: tableExists[0]?.exists,
      columns: columns.map((c: any) => ({ name: c.column_name, type: c.data_type })),
      row_count: rowCount,
      sample: sampleData,
      database_url_host: process.env.DATABASE_URL?.split('@')[1]?.split('/')[0] || 'unknown'
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message, stack: e.stack }, { status: 500 });
  }
}
