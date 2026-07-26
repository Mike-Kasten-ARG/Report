import { neon } from '@neondatabase/serverless';
export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const r = await sql`SELECT "PROD" as product, SUM("QTYORD") as quantity, SUM("NET.PRICE") as revenue, SUM("GP.DOLLARS") as gp FROM "NTE_SO_D" WHERE "PROD" IS NOT NULL AND TRIM("PROD")!='' GROUP BY "PROD" ORDER BY revenue DESC LIMIT 20`;
    return Response.json(r);
  } catch(e) { return Response.json({error:String(e)},{status:500}); }
}
