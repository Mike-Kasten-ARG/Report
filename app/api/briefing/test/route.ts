import { NextResponse } from "next/server";
import { runMorningBrief } from "../../../lib/briefing/run";
import { requireApiTenant } from "../../../lib/auth/sessionTenant";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

// TODO(auth): another dev owns permissions for briefing settings.

export async function POST(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const companyTag = scoped.companyTag;
    const result = await runMorningBrief({
      request: request,
      force: true,
      isTest: true,
    });
    if (!result.sent) {
      return NextResponse.json(
        {
          ok: false,
          error: result.error || "Test brief was not sent",
          skipped: result.skipped || null,
        },
        { status: 400 }
      );
    }
    return NextResponse.json({ ok: true, result: result });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e && e.message ? e.message : "Test brief failed" }, { status: 500 });
  }
}
