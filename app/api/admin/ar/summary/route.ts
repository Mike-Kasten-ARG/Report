import { NextResponse } from "next/server";
import { requireMcubedArAdmin } from "../../../../lib/mcubedAr/guard";
import { arErrorResponse } from "../../../../lib/mcubedAr/http";
import { getArSummary } from "../../../../lib/mcubedAr/summary";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const gated = await requireMcubedArAdmin();
  if (!gated.ok) return gated.response;
  try {
    return NextResponse.json(await getArSummary());
  } catch (err) {
    return arErrorResponse(err);
  }
}
