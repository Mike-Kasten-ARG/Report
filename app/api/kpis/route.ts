import { neon } from '@neondatabase/serverless';
export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const r = await sql`SELECT COALESCE(SUM("MDSE.TOT"),0) as total_revenue, COUNT(DISTINCT "ORD#") as total_orders, COALESCE(SUM("GP$"),0) as total_gp, CASE WHEN COALESCE(SUM("MDSE.TOT"),0)>0 THEN ROUND(COALESCE(SUM("GP$"),0)/SUM("MDSE.TOT")*100,1) ELSE 0 END as gp_percent FROM "NTE_SO_H"`;
    return Response.json(r[0]);
  } catch(e) { return Response.json({error:String(e)},{status:500}); }
}
