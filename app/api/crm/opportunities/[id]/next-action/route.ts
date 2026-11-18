import { NextResponse } from "next/server";
import { requireCrmAccountsApi } from "../../../../../lib/crm/accountsAuth";
import { crmAuditClosedStageEvent, writeCrmAuditEvent } from "../../../../../lib/crm/audit";
import { getCrmOpportunity, updateCrmOpportunity } from "../../../../../lib/crm/opportunities";
import {
  isWriteParseError,
  opportunityPatchFields,
  parseOpportunityWrite,
  requireStageChangeNextAction,
  type CrmOpportunity,
} from "../../../../../lib/crm/opportunityModel";
import { crmOpportunityHref } from "../../../../../lib/crm/opportunityRoutes";
import { crmErrorText, crmRouteStatus } from "../../../../../lib/crm/schemaErrors";
import { demoJson } from "../../../../../lib/demo/session";
import { internalErrorResponse } from "../../../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * LIVE Today stage slot — PATCH /api/crm/opportunities/[id]/next-action
 * Accepts stage + nextAction/next_action + nextActionAt/next_action_at and
 * nextActionDue/next_action_due. Quote / Won / Lost stay gated.
 */

function withNextActionAliases(opportunity: CrmOpportunity) {
  const due = opportunity.nextActionDue || "";
  return {
    ...opportunity,
    next_action: opportunity.nextAction,
    next_action_due: due,
    nextActionAt: due,
    next_action_at: due,
  };
}

export async function PATCH(request: Request, context: { params: { id: string } }) {
  try {
    const gated = await requireCrmAccountsApi(request);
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
    const fields = opportunityPatchFields(body as Record<string, unknown>);
    if (!fields.length) {
      return NextResponse.json({ error: "No fields to update" }, { status: 400 });
    }
    const existing = await getCrmOpportunity({
      tenantId: gated.tenantId,
      companyTag: gated.companyTag,
      opportunityId: opportunityId,
    });
    if (!existing || !existing.opportunity) {
      return NextResponse.json({ error: "Opportunity not found" }, { status: 404 });
    }
    const previousStage = existing.opportunity.stage;
    const nextAction = parsed.nextAction || existing.opportunity.nextAction;
    const nextActionDue = parsed.nextActionDue || existing.opportunity.nextActionDue;
    if (fields.indexOf("stage") >= 0) {
      const gate = requireStageChangeNextAction({
        from: previousStage,
        to: parsed.stage,
        nextAction: nextAction,
        nextActionDue: nextActionDue,
      });
      if (gate) {
        return NextResponse.json({ error: gate }, { status: 400 });
      }
    }
    if (nextAction && fields.indexOf("nextAction") < 0) fields.push("nextAction");
    if (nextActionDue && fields.indexOf("nextActionDue") < 0) fields.push("nextActionDue");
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
    const opportunity = withNextActionAliases(data.opportunity);
    return demoJson({
      opportunity: opportunity,
      nextAction: opportunity.nextAction,
      next_action: opportunity.nextAction,
      nextActionDue: opportunity.nextActionDue,
      next_action_due: opportunity.nextActionDue,
      nextActionAt: opportunity.nextActionDue,
      next_action_at: opportunity.nextActionDue,
      quotes: data.quotes,
      tenantId: gated.tenantId,
      source: data.source,
    });
  } catch (e: any) {
    const msg = crmErrorText(e, "Failed to update CRM next action");
    const __status = crmRouteStatus(msg);
    if (__status === 503 || __status < 500) {
      return NextResponse.json({ error: msg, source: { env: "CRM_DATABASE_URL" } }, { status: __status });
    }
    return internalErrorResponse(e, 'crm/opportunities/id/next-action');
  }
}
