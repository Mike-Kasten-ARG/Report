import { NextResponse } from "next/server";
import { requireMcubedArAdmin } from "../../../../lib/mcubedAr/guard";
import { arErrorResponse } from "../../../../lib/mcubedAr/http";
import { listLedger } from "../../../../lib/mcubedAr/ledger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const gated = await requireMcubedArAdmin();
  if (!gated.ok) return gated.response;
  try {
    const url = new URL(request.url);
    const limitRaw = url.searchParams.get("limit");
    const cursor = url.searchParams.get("cursor");
    const limit = limitRaw != null && limitRaw !== "" ? Number(limitRaw) : undefined;
    return NextResponse.json(await listLedger({ limit, cursor }));
  } catch (err) {
    return arErrorResponse(err);
  }
}
