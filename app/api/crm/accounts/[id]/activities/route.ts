import { NextResponse } from "next/server";
import { requireCrmActivityApi } from "../../../../../lib/crm/activityAuth";
import {
  createCrmFollowUp,
  crmFollowUpHttpStatus,
  listCrmFollowUps,
  requireCrmFollowUpAccount,
} from "../../../../../lib/crm/activitiesMvp";
import { crmErrorText } from "../../../../../lib/crm/schemaErrors";
import { demoJson } from "../../../../../lib/demo/session";
import { internalErrorResponse } from "../../../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** CRM #2 — list/create follow-up activities for one tenant-scoped account. */
export async function GET(request: Request, context: { params: { id: string } }) {
  try {
    const gated = await requireCrmActivityApi(request);
    if (!gated.ok) return gated.response;
    const accountCustNum = await requireCrmFollowUpAccount({
      tenantId: gated.tenantId,
      accountCustNum: decodeURIComponent(String((context.params && context.params.id) || "")),
      scope: gated.scope,
    });
    const { searchParams } = new URL(request.url);
    const activities = await listCrmFollowUps({
      tenantId: gated.tenantId,
      accountCustNum: accountCustNum,
      limit: searchParams.get("limit") ? Number(searchParams.get("limit")) : 100,
      scope: gated.scope,
    });
    return demoJson(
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
    {
      const __status = crmFollowUpHttpStatus(msg);
      if (__status === 503 || __status < 500) {
        return NextResponse.json({ error: msg, source: { env: "CRM_DATABASE_URL", table: "public.crm_activities" } }, { status: __status });
      }
      return internalErrorResponse(e, "crm/accounts/id/activities");
    }
  }
}

export async function POST(request: Request, context: { params: { id: string } }) {
  try {
    const gated = await requireCrmActivityApi(request);
    if (!gated.ok) return gated.response;
    const accountCustNum = decodeURIComponent(String((context.params && context.params.id) || "")).trim();
    const body = await request.json().catch(function () {
      return {};
    });
    const saved = await createCrmFollowUp({
      tenantId: gated.tenantId,
      createdBy: gated.username,
      accountCustNum: accountCustNum,
      scope: gated.scope,
      opportunityId: body && (body.opportunityId || body.opportunity_id),
      type: body && (body.type || body.noteType || body.note_type),
      body: body && (body.body || body.text || body.note),
      followUpAt: body && (body.followUpAt || body.follow_up_at),
    });
    return demoJson({ activity: saved, tenantId: gated.tenantId }, { status: 201 });
  } catch (e: any) {
    const msg = crmErrorText(e, "Failed to create account activity");
    {
      const __status = crmFollowUpHttpStatus(msg);
      if (__status === 503 || __status < 500) {
        return NextResponse.json({ error: msg }, { status: __status });
      }
      return internalErrorResponse(e, "crm/accounts/id/activities");
    }
  }
}
