import { NextResponse } from "next/server";
import { listCrmFollowUps } from "../../../lib/crm/activity";
import { requireCrmActivityApi } from "../../../lib/crm/activityAuth";
import { buildSalesTodayList, parseIsoDate, todayIso } from "../../../lib/crm/salesWorkflow";
import { crmErrorText, crmRouteStatus } from "../../../lib/crm/schemaErrors";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Simple Today list from public.crm_activities follow-up dates. Not a month grid. */
export async function GET(request: Request) {
  try {
    const gated = await requireCrmActivityApi();
    if (!gated.ok) return gated.response;
    const { searchParams } = new URL(request.url);
    const date = parseIsoDate(searchParams.get("date")) || todayIso();
    const activities = await listCrmFollowUps({ tenantId: gated.tenantId, limit: 250 });
    const list = buildSalesTodayList({ today: date, activities: activities });
    return NextResponse.json(
      {
        date: date,
        items: list.items,
        overdue: list.overdue,
        href: list.href,
        source: { env: "CRM_DATABASE_URL", table: "public.crm_activities" },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (e: any) {
    const msg = crmErrorText(e, "Failed to load CRM today list");
    return NextResponse.json(
      { error: msg, source: { env: "CRM_DATABASE_URL", table: "public.crm_activities" } },
      { status: crmRouteStatus(msg) }
    );
  }
}
