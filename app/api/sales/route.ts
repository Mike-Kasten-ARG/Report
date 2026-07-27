import { neon } from '@neondatabase/serverless';
export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const r = await sql`SELECT h."BRANCH" as branch, SUM(d."LINE.EXT") as revenue, COUNT(DISTINCT h."INVOICE") as invoices, SUM(d."LINE.GP$") as gp FROM "NTE_INVOICE_H" h JOIN "NTE_INVOICE_D" d ON h."INVOICE" = d."INVOICE#" WHERE h."BRANCH" IS NOT NULL AND TRIM(h."BRANCH")!='' GROUP BY h."BRANCH" ORDER BY revenue DESC LIMIT 20`;
    return Response.json(r);
  } catch(e) { return Response.json({error:String(e)},{status:500}); }
}
