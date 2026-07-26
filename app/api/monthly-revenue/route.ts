import { neon } from '@neondatabase/serverless';
export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const r = await sql`SELECT TO_CHAR("DATE"::date, 'YYYY-MM') as month, SUM("MDSE.TOT") as revenue, COUNT(DISTINCT "ORD#") as orders FROM "NTE_SO_H" WHERE "DATE" IS NOT NULL GROUP BY TO_CHAR("DATE"::date, 'YYYY-MM') ORDER BY month DESC LIMIT 24`;
    return Response.json(r);
  } catch(e) { return Response.json({error:String(e)},{status:500}); }
}
