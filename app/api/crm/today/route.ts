import { NextResponse } from "next/server";
import { requireCrmActivityApi } from "../../../lib/crm/activityAuth";
import { listCrmTodayFollowUps } from "../../../lib/crm/activitiesMvp";
import { asCrmTodayFeedItem } from "../../../lib/crm/activitiesMvpModel";
import { crmErrorText, crmRouteStatus } from "../../../lib/crm/schemaErrors";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** CRM #2 — follow-ups due today (activity follow_up_at + opp next_action_due). */
export async function GET(request: Request) {
  try {
    const gated = await requireCrmActivityApi();
    if (!gated.ok) return gated.response;
    const { searchParams } = new URL(request.url);
    const data = await listCrmTodayFollowUps({
      tenantId: gated.tenantId,
      asOf: searchParams.get("date") || searchParams.get("asOf") || searchParams.get("as_of"),
      limit: searchParams.get("limit") ? Number(searchParams.get("limit")) : 100,
    });
    return NextResponse.json(
      {
        asOf: data.asOf,
        date: data.asOf,
        followUps: data.followUps.map(asCrmTodayFeedItem),
        tenantId: gated.tenantId,
        source: {
          env: "CRM_DATABASE_URL",
          tables: ["public.crm_activities", "public.crm_opportunities"],
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (e: any) {
    const msg = crmErrorText(e, "Failed to load CRM today follow-ups");
    return NextResponse.json(
      { error: msg, source: { env: "CRM_DATABASE_URL", table: "public.crm_activities" } },
      { status: crmRouteStatus(msg) }
    );
  }
}
