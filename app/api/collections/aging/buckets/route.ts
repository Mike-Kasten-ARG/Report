import { NextResponse } from "next/server";
import { respondAgingSummary } from "../../../../lib/collections/agingApi";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Alias of GET /api/collections/aging for homepage card binders. */
export async function GET(request: Request) {
  try {
    return await respondAgingSummary(request);
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Failed to load aging buckets" }, { status: 500 });
  }
}
