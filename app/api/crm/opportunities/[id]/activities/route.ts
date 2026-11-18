import { NextResponse } from "next/server";
import { requireCrmActivityApi } from "../../../../../lib/crm/activityAuth";
import {
  createCrmFollowUp,
  crmFollowUpHttpStatus,
  listCrmFollowUps,
  loadCrmFollowUpOpportunity,
  requireCrmFollowUpOpportunity,
} from "../../../../../lib/crm/activitiesMvp";
import { crmErrorText } from "../../../../../lib/crm/schemaErrors";
import { demoJson } from "../../../../../lib/demo/session";
import { internalErrorResponse } from "../../../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** CRM #2 — list/create follow-up activities for one tenant-scoped opportunity. */
export async function GET(request: Request, context: { params: { id: string } }) {
  try {
    const gated = await requireCrmActivityApi(request);
    if (!gated.ok) return gated.response;
    const parent = await loadCrmFollowUpOpportunity({
      tenantId: gated.tenantId,
      opportunityId: decodeURIComponent(String((context.params && context.params.id) || "")),
      scope: gated.scope,
    });
    const { searchParams } = new URL(request.url);
    const activities = await listCrmFollowUps({
      tenantId: gated.tenantId,
      opportunityId: parent.opportunityId,
      accountCustNum: parent.accountCustNum || undefined,
      limit: searchParams.get("limit") ? Number(searchParams.get("limit")) : 100,
      scope: gated.scope,
    });
    return demoJson(
      {
        activities: activities,
        opportunityId: parent.opportunityId,
        accountCustNum: parent.accountCustNum,
        tenantId: gated.tenantId,
        source: { env: "CRM_DATABASE_URL", table: "public.crm_activities" },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (e: any) {
    const msg = crmErrorText(e, "Failed to load opportunity activities");
    const status = crmFollowUpHttpStatus(msg);
    if (status === 503 || status < 500) {
      return NextResponse.json(
        { error: msg, source: { env: "CRM_DATABASE_URL", table: "public.crm_activities" } },
        { status: status }
      );
    }
    return internalErrorResponse(e, "crm/opportunities/id/activities");
  }
}

export async function POST(request: Request, context: { params: { id: string } }) {
  try {
    const gated = await requireCrmActivityApi(request);
    if (!gated.ok) return gated.response;
    const parent = await requireCrmFollowUpOpportunity({
      tenantId: gated.tenantId,
      opportunityId: decodeURIComponent(String((context.params && context.params.id) || "")),
      scope: gated.scope,
    });
    const body = await request.json().catch(function () {
      return {};
    });
    const bodyAccount = String(
      (body && (body.accountCustNum || body.account_cust_num || body.nteCustomerId || body.nte_customer_id)) || ""
    ).trim();
    if (bodyAccount && bodyAccount !== parent.accountCustNum) {
      return NextResponse.json({ error: "opportunity does not belong to this account" }, { status: 400 });
    }
    const saved = await createCrmFollowUp({
      tenantId: gated.tenantId,
      createdBy: gated.username,
      accountCustNum: parent.accountCustNum,
      scope: gated.scope,
      opportunityId: parent.opportunityId,
      type: body && (body.type || body.noteType || body.note_type),
      body: body && (body.body || body.text || body.note),
      followUpAt: body && (body.followUpAt || body.follow_up_at),
    });
    return demoJson({ activity: saved, tenantId: gated.tenantId }, { status: 201 });
  } catch (e: any) {
    const msg = crmErrorText(e, "Failed to create opportunity activity");
    const status = crmFollowUpHttpStatus(msg);
    if (status === 503 || status < 500) {
      return NextResponse.json({ error: msg }, { status: status });
    }
    return internalErrorResponse(e, "crm/opportunities/id/activities");
  }
}
