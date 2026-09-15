import { NextResponse } from "next/server";
import { listScorecardBriefMeta } from "../../../lib/briefing/scorecards";
import { requireApiSessionTab } from "../../../lib/auth/sessionTenant";

export const dynamic = "force-dynamic";

export async function GET() {
  const scoped = await requireApiSessionTab("briefing");
  if (!scoped.ok) return scoped.response;
  return NextResponse.json({ scorecards: listScorecardBriefMeta() });
}
