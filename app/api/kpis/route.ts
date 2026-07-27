import { neon } from '@neondatabase/serverless';
export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const r = await sql`SELECT COUNT(DISTINCT h."INVOICE") as total_invoices, COALESCE(SUM(d."LINE.EXT"),0) as total_revenue, COALESCE(SUM(d."QTY"),0) as total_qty, COALESCE(SUM(d."LINE.GP$"),0) as total_gp, CASE WHEN COALESCE(SUM(d."LINE.EXT"),0)>0 THEN ROUND(COALESCE(SUM(d."LINE.GP$"),0)/SUM(d."LINE.EXT")*100,1) ELSE 0 END as gp_percent FROM "NTE_INVOICE_H" h JOIN "NTE_INVOICE_D" d ON h."INVOICE" = d."INVOICE#"`;
    return Response.json(r[0]);
  } catch(e) { return Response.json({error:String(e)},{status:500}); }
}
