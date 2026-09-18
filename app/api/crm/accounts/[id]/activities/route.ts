import { NextResponse } from "next/server";
import { requireCrmActivityApi } from "../../../../../lib/crm/activityAuth";
import { createCrmFollowUp, listCrmFollowUps } from "../../../../../lib/crm/activitiesMvp";
import { crmErrorText, crmRouteStatus } from "../../../../../lib/crm/schemaErrors";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function clientError(msg: string) {
  return /required|type must be|too long|ISO date|accountCustNum/i.test(msg);
}

function statusFor(msg: string) {
  if (crmRouteStatus(msg) === 503) return 503;
  return clientError(msg) ? 400 : 500;
}

/** CRM #2 — list/create follow-up activities for one account. */
export async function GET(request: Request, context: { params: { id: string } }) {
  try {
    const gated = await requireCrmActivityApi();
    if (!gated.ok) return gated.response;
    const accountCustNum = decodeURIComponent(String((context.params && context.params.id) || "")).trim();
    if (!accountCustNum) {
      return NextResponse.json({ error: "accountCustNum is required" }, { status: 400 });
    }
    const { searchParams } = new URL(request.url);
    const activities = await listCrmFollowUps({
      tenantId: gated.tenantId,
      accountCustNum: accountCustNum,
      limit: searchParams.get("limit") ? Number(searchParams.get("limit")) : 100,
    });
    return NextResponse.json(
      {
        activities: activities,
        accountCustNum: accountCustNum,
        tenantId: gated.tenantId,
        source: { env: "CRM_DATABASE_URL", table: "public.crm_activities" },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (e: any) {
    const msg = crmErrorText(e, "Failed to load account activities");
    return NextResponse.json({ error: msg, source: { env: "CRM_DATABASE_URL", table: "public.crm_activities" } }, { status: statusFor(msg) });
  }
}

export async function POST(request: Request, context: { params: { id: string } }) {
  try {
    const gated = await requireCrmActivityApi();
    if (!gated.ok) return gated.response;
    const accountCustNum = decodeURIComponent(String((context.params && context.params.id) || "")).trim();
    if (!accountCustNum) {
      return NextResponse.json({ error: "accountCustNum is required" }, { status: 400 });
    }
    const body = await request.json().catch(function () {
      return {};
    });
    const saved = await createCrmFollowUp({
      tenantId: gated.tenantId,
      createdBy: gated.username,
      accountCustNum: accountCustNum,
      opportunityId: body && (body.opportunityId || body.opportunity_id),
      type: body && (body.type || body.noteType || body.note_type),
      body: body && (body.body || body.text || body.note),
      followUpAt: body && (body.followUpAt || body.follow_up_at),
    });
    return NextResponse.json({ activity: saved, tenantId: gated.tenantId }, { status: 201 });
  } catch (e: any) {
    const msg = crmErrorText(e, "Failed to create account activity");
    return NextResponse.json({ error: msg }, { status: statusFor(msg) });
  }
}
