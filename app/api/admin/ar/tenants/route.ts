import { NextResponse } from "next/server";
import { requireMcubedArAdmin } from "../../../../lib/mcubedAr/guard";
import { arErrorResponse } from "../../../../lib/mcubedAr/http";
import { listArTenants } from "../../../../lib/mcubedAr/tenants";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const gated = await requireMcubedArAdmin();
  if (!gated.ok) return gated.response;
  try {
    return NextResponse.json({ rows: await listArTenants() });
  } catch (err) {
    return arErrorResponse(err);
  }
}
