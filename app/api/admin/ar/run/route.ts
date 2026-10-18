import { NextResponse } from "next/server";
import { requireMcubedArAdmin } from "../../../../lib/mcubedArRun/requireMcubedArAdmin";
import { dryRunPayload, runMcubedAr } from "../../../../lib/mcubedArRun/run";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function wantsDryRun(request: Request) {
  const url = new URL(request.url);
  const raw = url.searchParams.get("dryRun");
  if (raw == null) return false;
  const value = String(raw).trim().toLowerCase();
  return value === "1" || value === "true" || value === "yes";
}

export async function POST(request: Request) {
  const gated = await requireMcubedArAdmin();
  if (!gated.ok) return gated.response;
  try {
    if (wantsDryRun(request)) {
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
  } catch (e: unknown) {
    const message = e && typeof e === "object" && "message" in e ? String((e as { message: unknown }).message) : "AR run failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
