import { neon } from '@neondatabase/serverless';
export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const r = await sql`SELECT d."PROD" as product, d."PROD.DESC" as description, SUM(d."LINE.EXT") as revenue, SUM(d."QTY") as quantity, SUM(d."LINE.GP$") as gp FROM "NTE_INVOICE_D" d WHERE d."PROD" IS NOT NULL AND TRIM(d."PROD")!='' GROUP BY d."PROD", d."PROD.DESC" ORDER BY revenue DESC LIMIT 20`;
    return Response.json(r);
  } catch(e) { return Response.json({error:String(e)},{status:500}); }
}
