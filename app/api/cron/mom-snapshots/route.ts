import { NextResponse } from "next/server";
import { briefingInternalSecretMissingResponse } from "../../../lib/auth/sessionTenant";
import { runScheduledMomSnapshots } from "../../../lib/mom/run";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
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
  const missingSecret = briefingInternalSecretMissingResponse();
  if (missingSecret) return missingSecret;
  try {
    const url = new URL(request.url);
    const force = url.searchParams.get("force") === "1" || url.searchParams.get("backfill") === "1";
    const result = await runScheduledMomSnapshots({ request: request, force: force });
    return NextResponse.json({ ok: true, result: result });
  } catch (e: any) {
    return NextResponse.json(
      { ok: false, error: e && e.message ? e.message : "MoM snapshot cron failed" },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}
