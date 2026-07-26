import { neon } from '@neondatabase/serverless';
export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const r = await sql`SELECT "SHIPTO.STATE" as state, SUM("MDSE.TOT") as revenue, COUNT(DISTINCT "ORD#") as orders FROM "NTE_SO_H" WHERE "SHIPTO.STATE" IS NOT NULL AND TRIM("SHIPTO.STATE")!='' GROUP BY "SHIPTO.STATE" ORDER BY revenue DESC LIMIT 20`;
    return Response.json(r);
  } catch(e) { return Response.json({error:String(e)},{status:500}); }
}
