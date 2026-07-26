import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const { searchParams } = new URL(request.url);
    const sort = searchParams.get("sort") || "top";
    const limit = parseInt(searchParams.get("limit") || "20");

    const result = sort === "bottom"
      ? await sql`
          SELECT "PROD" as product, SUM("NET.PRICE"::numeric) as total, COUNT(DISTINCT "ORDER#") as count, SUM("QTYORD"::numeric) as quantity
          FROM nte_so_d WHERE "NET.PRICE" IS NOT NULL
          GROUP BY "PROD" ORDER BY SUM("NET.PRICE"::numeric) ASC NULLS LAST LIMIT ${limit}
        `
      : await sql`
          SELECT "PROD" as product, SUM("NET.PRICE"::numeric) as total, COUNT(DISTINCT "ORDER#") as count, SUM("QTYORD"::numeric) as quantity
          FROM nte_so_d WHERE "NET.PRICE" IS NOT NULL
          GROUP BY "PROD" ORDER BY SUM("NET.PRICE"::numeric) DESC NULLS LAST LIMIT ${limit}
        `;

    return NextResponse.json(result.map((r: any) => ({
      product: r.product || "Unknown",
      total: Number(r.total || 0),
      count: Number(r.count || 0),
      quantity: Number(r.quantity || 0)
    })));
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}