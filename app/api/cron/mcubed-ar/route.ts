import { NextResponse } from "next/server";
import { cronAuthorized } from "../../../lib/mcubedArRun/cronAuth";
import { runMcubedAr } from "../../../lib/mcubedArRun/run";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

async function handle(request: Request) {
  if (!cronAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await runMcubedAr();
    return NextResponse.json({
      ok: true,
      today: result.today,
      created: result.created.length,
      sent: result.sent.length,
      held: result.heldEmails.length,
      deliveryRefreshed: result.deliveryRefreshed,
    });
  } catch (err) {
    console.error("[mcubed-ar-cron]", err);
    return NextResponse.json({ ok: false, error: "Request failed" }, { status: 500 });
  }
}

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}
