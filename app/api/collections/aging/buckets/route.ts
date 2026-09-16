import { NextResponse } from "next/server";
import { respondAgingBuckets } from "../../../../lib/collections/agingApi";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Coder 4 homepage contract.
 * Same SQL as GET /api/collections/aging — not a second warehouse query.
 * { buckets: [{ id, label, customerCount, openAmount, currency: "USD" }] }
 */
export async function GET(request: Request) {
  try {
    return await respondAgingBuckets(request);
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Failed to load aging buckets" }, { status: 500 });
  }
}
