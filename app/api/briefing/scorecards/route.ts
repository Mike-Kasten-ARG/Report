import { NextResponse } from "next/server";
import { listScorecardBriefMeta } from "../../../lib/briefing/scorecards";
import { requireApiSessionTenant } from "../../../lib/auth/sessionTenant";

export const dynamic = "force-dynamic";

export async function GET() {
  const scoped = await requireApiSessionTenant();
  if (!scoped.ok) return scoped.response;
  return NextResponse.json({ scorecards: listScorecardBriefMeta() });
}
