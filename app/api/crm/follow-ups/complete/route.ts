import { NextResponse } from "next/server";
import { requireCrmActivityApi } from "../../../../lib/crm/activityAuth";
import {
  isCrmFollowUpClientError,
  parseCrmFollowUpCompleteWrite,
} from "../../../../lib/crm/followUpComplete";
import { applyCrmFollowUpWrite } from "../../../../lib/crm/followUpCompleteStore";
import { demoJson } from "../../../../lib/demo/session";
import { crmHttpResponse } from "../../../../lib/crm/httpError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * POST /api/crm/follow-ups/complete
 * Complete (or reschedule) a Today follow-up in one transaction.
 * Clears activity follow_up_at + opportunity next_action_due. No stage move.
 */
export async function POST(request: Request) {
  try {
    const gated = await requireCrmActivityApi(request);
    if (!gated.ok) return gated.response;
    const body = await request.json().catch(function () {
      return null;
    });
    const parsed = parseCrmFollowUpCompleteWrite(body);
    if ("error" in parsed) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }
    const result = await applyCrmFollowUpWrite({
      tenantId: gated.tenantId,
      actorId: gated.userId,
      actorLabel: gated.username,
      scope: gated.scope,
      write: parsed,
    });
    return demoJson({
      ok: true,
      mode: result.mode,
      activityId: result.target.activityId,
      opportunityId: result.target.opportunityId,
      accountCustNum: result.target.accountCustNum,
      tenantId: gated.tenantId,
    });
  } catch (e: unknown) {
    if (isCrmFollowUpClientError(e)) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    return crmHttpResponse(e, "crm/follow-ups/complete", { fallback: "Failed to complete CRM follow-up" });
  }
}
