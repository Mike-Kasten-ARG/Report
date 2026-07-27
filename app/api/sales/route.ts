import { neon } from '@neondatabase/serverless';
export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const r = await sql`SELECT "SLSMAN" as salesman, SUM("MDSE.TOT") as revenue, COUNT(DISTINCT "ORD#") as orders, SUM("GP$") as gp FROM "NTE_SO_H" WHERE "SLSMAN" IS NOT NULL AND TRIM("SLSMAN")!='' GROUP BY "SLSMAN" ORDER BY revenue DESC LIMIT 20`;
    return Response.json(r);
  } catch(e) { return Response.json({error:String(e)},{status:500}); }
}
