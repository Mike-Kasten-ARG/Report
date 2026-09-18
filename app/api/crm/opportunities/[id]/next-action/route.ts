import { NextResponse } from "next/server";
import { requireCrmAccountsApi } from "../../../../../lib/crm/accountsAuth";
import { crmAuditClosedStageEvent, writeCrmAuditEvent } from "../../../../../lib/crm/audit";
import { getCrmOpportunity, updateCrmOpportunity } from "../../../../../lib/crm/opportunities";
import {
  isWriteParseError,
  parseOpportunityWrite,
  requireStageChangeNextAction,
} from "../../../../../lib/crm/opportunityModel";
import { crmOpportunityHref } from "../../../../../lib/crm/opportunityRoutes";
import { crmErrorText, crmRouteStatus } from "../../../../../lib/crm/schemaErrors";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Today field slot persist path.
 * Same next_action gate as PATCH /api/crm/opportunities/[id].
 * Accepts nextAction + nextActionAt aliases from fieldPathClient.
 */
export async function PATCH(request: Request, context: { params: { id: string } }) {
  try {
    const gated = await requireCrmAccountsApi();
    if (!gated.ok) return gated.response;
    const opportunityId = decodeURIComponent(String((context.params && context.params.id) || "")).trim();
    if (!opportunityId) {
      return NextResponse.json({ error: "opportunityId is required" }, { status: 400 });
    }
    const body = await request.json().catch(function () {
      return null;
    });
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid body" }, { status: 400 });
    }
    const parsed = parseOpportunityWrite(body, { requireName: false });
    if (isWriteParseError(parsed)) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }
    const existing = await getCrmOpportunity({ tenantId: gated.tenantId, opportunityId: opportunityId });
    if (!existing || !existing.opportunity) {
      return NextResponse.json({ error: "Opportunity not found" }, { status: 404 });
    }
    const previousStage = existing.opportunity.stage;
    const nextAction = parsed.nextAction || existing.opportunity.nextAction;
    const nextActionDue = parsed.nextActionDue || existing.opportunity.nextActionDue;
    const requestedStage = String((body as { stage?: unknown }).stage || "").trim();
    const nextStage = requestedStage ? parsed.stage : previousStage;
    const gate = requireStageChangeNextAction({
      from: previousStage,
      to: nextStage,
      nextAction: nextAction,
      nextActionDue: nextActionDue,
    });
    if (gate) {
      return NextResponse.json({ error: gate }, { status: 400 });
    }
    const fields = ["stage", "nextAction", "nextActionDue"];
    parsed.stage = nextStage;
    parsed.nextAction = nextAction;
    parsed.nextActionDue = nextActionDue;
    const data = await updateCrmOpportunity({
      tenantId: gated.tenantId,
      opportunityId: opportunityId,
      patch: parsed,
      fields: fields,
    });
    if (!data) {
      return NextResponse.json({ error: "Opportunity not found" }, { status: 404 });
    }
    const closed = crmAuditClosedStageEvent(previousStage, data.opportunity.stage);
    if (closed) {
      await writeCrmAuditEvent({
        tenantId: gated.tenantId,
        actorId: gated.userId,
        actorLabel: gated.username,
        eventType: closed.eventType,
        entityType: "opportunity",
        entityId: data.opportunity.id,
        entityHref: crmOpportunityHref(data.opportunity.id),
        summary: closed.summaryPrefix + (data.opportunity.name || data.opportunity.id),
        metadata: {
          stage: data.opportunity.stage,
          previousStage: previousStage,
          amount: data.opportunity.amount,
          lostReason: data.opportunity.lostReason,
        },
      });
    }
    return NextResponse.json({
      opportunity: data.opportunity,
      quotes: data.quotes,
      tenantId: gated.tenantId,
      source: data.source,
    });
  } catch (e: any) {
    const msg = crmErrorText(e, "Failed to update opportunity next action");
    return NextResponse.json({ error: msg, source: { env: "CRM_DATABASE_URL" } }, { status: crmRouteStatus(msg) });
  }
}
