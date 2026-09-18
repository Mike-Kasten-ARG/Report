import { NextResponse } from "next/server";
import { requireCrmAccountsApi } from "../../../lib/crm/accountsAuth";
import { createCrmActivity } from "../../../lib/crm/activity";
import { writeCrmAuditEvent, CRM_AUDIT_EVENT_TYPES } from "../../../lib/crm/auditWrite";
import { createCrmOpportunity, listCrmOpportunities } from "../../../lib/crm/opportunities";
import { isWriteParseError, parseOpportunityWrite } from "../../../lib/crm/opportunityModel";
import { crmOpportunityHref, searchQueryFromParams, stageQueryFromParams } from "../../../lib/crm/opportunityRoutes";
import { parseStageNextActionFields, requireStageChangeNextAction } from "../../../lib/crm/salesWorkflow";
import { crmErrorText, crmRouteStatus } from "../../../lib/crm/schemaErrors";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const gated = await requireCrmAccountsApi();
    if (!gated.ok) return gated.response;
    const { searchParams } = new URL(request.url);
    const q = searchQueryFromParams({ q: searchParams.get("q") || "" });
    const stage = stageQueryFromParams({ stage: searchParams.get("stage") || "" });
    const data = await listCrmOpportunities({ tenantId: gated.tenantId, q: q, stage: stage });
    return NextResponse.json({
      opportunities: data.opportunities,
      pipeline: data.pipeline,
      q: q,
      stage: stage,
      tenantId: gated.tenantId,
      source: data.source,
    });
  } catch (e: any) {
    const msg = crmErrorText(e, "Failed to load CRM opportunities");
    return NextResponse.json({ error: msg, source: { env: "CRM_DATABASE_URL" } }, { status: crmRouteStatus(msg) });
  }
}

export async function POST(request: Request) {
  try {
    const gated = await requireCrmAccountsApi();
    if (!gated.ok) return gated.response;
    const body = await request.json().catch(function () {
      return null;
    });
    const parsed = parseOpportunityWrite(body);
    if (isWriteParseError(parsed)) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }
    if (!parsed.name) {
      return NextResponse.json({ error: "name is required" }, { status: 400 });
    }
    const nextFields = parseStageNextActionFields(body);
    const gate = requireStageChangeNextAction({
      from: "",
      to: parsed.stage,
      nextAction: nextFields.nextAction,
      followUpAt: nextFields.followUpAt,
    });
    if (gate) {
      return NextResponse.json({ error: gate }, { status: 400 });
    }
    const data = await createCrmOpportunity({ tenantId: gated.tenantId, write: parsed });
    if (nextFields.nextAction && nextFields.followUpAt) {
      await createCrmActivity({
        tenantId: gated.tenantId,
        createdBy: gated.username,
        entityType: "opportunity",
        entityId: data.opportunity.id,
        entityName: data.opportunity.name,
        nteCustomerId: data.opportunity.nteCustomerId,
        opportunityId: data.opportunity.id,
        noteType: "note",
        body: nextFields.nextAction,
        followUpAt: nextFields.followUpAt,
        nextAction: nextFields.nextAction,
      });
    }
    await writeCrmAuditEvent({
      tenantId: gated.tenantId,
      actorId: gated.userId,
      actorLabel: gated.username,
      eventType: CRM_AUDIT_EVENT_TYPES.opportunityCreated,
      entityType: "opportunity",
      entityId: data.opportunity.id,
      entityHref: crmOpportunityHref(data.opportunity.id),
      summary: "Created opportunity " + data.opportunity.name,
      metadata: {
        stage: data.opportunity.stage,
        amount: data.opportunity.amount,
        owner: data.opportunity.owner,
        nteCustomerId: data.opportunity.nteCustomerId,
      },
    });
    return NextResponse.json(
      { opportunity: data.opportunity, quotes: data.quotes, tenantId: gated.tenantId, source: data.source },
      { status: 201 }
    );
  } catch (e: any) {
    const msg = crmErrorText(e, "Failed to create CRM opportunity");
    return NextResponse.json({ error: msg, source: { env: "CRM_DATABASE_URL" } }, { status: crmRouteStatus(msg) });
  }
}
