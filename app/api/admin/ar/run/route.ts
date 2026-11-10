import { NextResponse } from "next/server";
import { requireMcubedArAdmin } from "../../../../lib/mcubedAr";
import { arErrorResponse, readJsonBody } from "../../../../lib/mcubedAr/http";
import { dryRunPayload, runMcubedAr } from "../../../../lib/mcubedArRun/run";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function wantsDryRun(request: Request, body: Record<string, unknown>) {
  const url = new URL(request.url);
  const raw = url.searchParams.get("dryRun");
  if (raw != null) {
    const value = String(raw).trim().toLowerCase();
    return value === "1" || value === "true" || value === "yes";
  }
  return body.dryRun === true || body.dryRun === 1 || body.dryRun === "true";
}

export async function POST(request: Request) {
  const gated = await requireMcubedArAdmin();
  if (!gated.ok) return gated.response;
  try {
    const body = await readJsonBody(request);
    if (wantsDryRun(request, body)) {
      const preview = await dryRunPayload();
      return NextResponse.json(preview);
    }
    const result = await runMcubedAr();
    return NextResponse.json({
      today: result.today,
      created: result.created.length,
      sent: result.sent.length,
      held: result.heldEmails.length,
      deliveryRefreshed: result.deliveryRefreshed,
    });
  } catch (err) {
    return arErrorResponse(err);
  }
}
