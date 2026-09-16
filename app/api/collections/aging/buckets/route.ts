import { NextResponse } from "next/server";
import { respondAgingBuckets } from "../../../../lib/collections/agingApi";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Thin card alias of GET /api/collections/aging (same loadCollectionsAgingSummary SQL).
 * { buckets: [{ id, label, customerCount, openAmount, currency, lettersPath }] }
 */
export async function GET(request: Request) {
  try {
    return await respondAgingBuckets(request);
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Failed to load aging buckets" }, { status: 500 });
  }
}
