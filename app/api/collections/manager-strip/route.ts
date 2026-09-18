import { NextResponse } from "next/server";
import { managerStripResponse } from "../../../lib/collections/loadManagerStrip";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Thin Collections manager KPI payload.
 * Collections product gate (middleware + requireCollectionsTenant).
 */
export async function GET(request: Request) {
  const result = await managerStripResponse(request);
  if (!result.ok) return result.response;
  return NextResponse.json(result.data, { headers: { "Cache-Control": "no-store" } });
}
