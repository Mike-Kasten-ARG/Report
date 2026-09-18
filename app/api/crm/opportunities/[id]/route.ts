import { NextResponse } from "next/server";
import { requireCrmAccountsApi } from "../../../../lib/crm/accountsAuth";
import { createCrmActivity } from "../../../../lib/crm/activity";
import { crmAuditClosedStageEvent, writeCrmAuditEvent } from "../../../../lib/crm/audit";
import { getCrmOpportunity, updateCrmOpportunity } from "../../../../lib/crm/opportunities";
import { isWriteParseError, parseOpportunityWrite } from "../../../../lib/crm/opportunityModel";
import { crmOpportunityHref } from "../../../../lib/crm/opportunityRoutes";
import {
  parseStageNextActionFields,
  requireNextActionForStage,
  requireStageChangeNextAction,
} from "../../../../lib/crm/salesWorkflow";
import { crmErrorText, crmRouteStatus } from "../../../../lib/crm/schemaErrors";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function bodyFields(body: Record<string, unknown>): string[] {
  const keys = Object.keys(body);
  const out: string[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const mapped =
      key === "nte_customer_id"
        ? "nteCustomerId"
        : key === "contact_id"
          ? "contactId"
          : key === "close_date"
            ? "closeDate"
            : key === "lost_reason"
              ? "lostReason"
              : key;
    if (!seen[mapped]) {
      seen[mapped] = true;
      out.push(mapped);
    }
  }
  return out;
}

export async function GET(_request: Request, context: { params: { id: string } }) {
  try {
    const gated = await requireCrmAccountsApi();
    if (!gated.ok) return gated.response;
    const opportunityId = decodeURIComponent(String((context.params && context.params.id) || "")).trim();
    if (!opportunityId) {
      return NextResponse.json({ error: "opportunityId is required" }, { status: 400 });
    }
    const data = await getCrmOpportunity({ tenantId: gated.tenantId, opportunityId: opportunityId });
    if (!data) {
      return NextResponse.json({ error: "Opportunity not found" }, { status: 404 });
    }
    return NextResponse.json({
      opportunity: data.opportunity,
      quotes: data.quotes,
      tenantId: gated.tenantId,
      source: data.source,
    });
  } catch (e: any) {
    const msg = crmErrorText(e, "Failed to load CRM opportunity");
    return NextResponse.json({ error: msg, source: { env: "CRM_DATABASE_URL" } }, { status: crmRouteStatus(msg) });
  }
}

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
    const fields = bodyFields(body as Record<string, unknown>);
    if (!fields.length) {
      return NextResponse.json({ error: "No fields to update" }, { status: 400 });
    }
    let previousStage = "";
    const nextFields = parseStageNextActionFields(body);
    if (fields.indexOf("stage") >= 0) {
      const existing = await getCrmOpportunity({ tenantId: gated.tenantId, opportunityId: opportunityId });
      previousStage = existing && existing.opportunity ? existing.opportunity.stage : "";
      const gate = requireStageChangeNextAction({
        from: previousStage,
        to: parsed.stage,
        nextAction: nextFields.nextAction,
        followUpAt: nextFields.followUpAt,
      });
      if (gate) {
        return NextResponse.json({ error: gate }, { status: 400 });
      }
      if (requireNextActionForStage(parsed.stage) && previousStage && previousStage !== parsed.stage) {
        await createCrmActivity({
          tenantId: gated.tenantId,
          createdBy: gated.username,
          entityType: "opportunity",
          entityId: opportunityId,
          entityName: existing && existing.opportunity ? existing.opportunity.name : "",
          nteCustomerId: existing && existing.opportunity ? existing.opportunity.nteCustomerId : "",
          opportunityId: opportunityId,
          noteType: "note",
          body: nextFields.nextAction,
          followUpAt: nextFields.followUpAt,
          nextAction: nextFields.nextAction,
        });
      }
    }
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
    const msg = crmErrorText(e, "Failed to update CRM opportunity");
    return NextResponse.json({ error: msg, source: { env: "CRM_DATABASE_URL" } }, { status: crmRouteStatus(msg) });
  }
}
