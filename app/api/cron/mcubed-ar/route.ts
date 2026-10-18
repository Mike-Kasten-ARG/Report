import { NextResponse } from "next/server";
import { runMcubedAr } from "../../../lib/mcubedArRun/run";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

function cronAuthorized(request: Request) {
  const secret = (process.env.CRON_SECRET || "").trim();
  if (!secret) return false;
  const header = request.headers.get("authorization") || "";
  return header === "Bearer " + secret;
}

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
  } catch (e: unknown) {
    const message = e && typeof e === "object" && "message" in e ? String((e as { message: unknown }).message) : "Cron AR failed";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}
