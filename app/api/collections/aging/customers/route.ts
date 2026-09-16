import { NextResponse } from "next/server";
import { respondAgingCustomers } from "../../../../lib/collections/agingApi";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Alias of GET /api/collections/aging/:bucket */
export async function GET(request: Request) {
  try {
    return await respondAgingCustomers(request);
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Failed to load aging customers" }, { status: 500 });
  }
}
