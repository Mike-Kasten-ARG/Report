import { neon } from '@neondatabase/serverless';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const so_h = await sql`SELECT column_name FROM information_schema.columns WHERE table_name = 'NTE_SO_H' ORDER BY ordinal_position`;
    const so_d = await sql`SELECT column_name FROM information_schema.columns WHERE table_name = 'NTE_SO_D' ORDER BY ordinal_position`;
    const inv_h = await sql`SELECT column_name FROM information_schema.columns WHERE table_name = 'NTE_INVOICE_H' ORDER BY ordinal_position`;
    const inv_d = await sql`SELECT column_name FROM information_schema.columns WHERE table_name = 'NTE_INVOICE_D' ORDER BY ordinal_position`;
    const so_h_c = await sql`SELECT COUNT(*) as c FROM "NTE_SO_H"`;
    const so_d_c = await sql`SELECT COUNT(*) as c FROM "NTE_SO_D"`;
    let inv_h_c = [{c:'err'}]; try { inv_h_c = await sql`SELECT COUNT(*) as c FROM "NTE_INVOICE_H"`; } catch(e){}
    let inv_d_c = [{c:'err'}]; try { inv_d_c = await sql`SELECT COUNT(*) as c FROM "NTE_INVOICE_D"`; } catch(e){}
    return NextResponse.json({NTE_SO_H:{cols:so_h,rows:so_h_c[0]?.c},NTE_SO_D:{cols:so_d,rows:so_d_c[0]?.c},NTE_INVOICE_H:{cols:inv_h,rows:inv_h_c[0]?.c},NTE_INVOICE_D:{cols:inv_d,rows:inv_d_c[0]?.c}});
  } catch(e) { return NextResponse.json({error:String(e)},{status:500}); }
}