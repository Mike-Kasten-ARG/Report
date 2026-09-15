import { NextResponse } from "next/server";
import { listScorecardBriefMeta } from "../../../lib/briefing/scorecards";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ scorecards: listScorecardBriefMeta() });
}
