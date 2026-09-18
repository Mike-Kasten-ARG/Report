import { NextResponse } from "next/server";
import { requireCrmAccountsApi } from "../../../lib/crm/accountsAuth";
import { writeCrmAuditEvent, CRM_AUDIT_EVENT_TYPES } from "../../../lib/crm/auditWrite";
import { resolveCrmBookScope } from "../../../lib/crm/bookScope";
import { createCrmOpportunity, listCrmOpportunities } from "../../../lib/crm/opportunities";
import { isWriteParseError, parseOpportunityWrite } from "../../../lib/crm/opportunityModel";
import { crmOpportunityHref, searchQueryFromParams, stageQueryFromParams } from "../../../lib/crm/opportunityRoutes";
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
    const bookScope = await resolveCrmBookScope({
      userId: gated.userId,
      tenantId: gated.tenantId,
      isMaster: gated.isMaster,
    });
    const data = await listCrmOpportunities({
      tenantId: gated.tenantId,
      q: q,
      stage: stage,
      bookScope: bookScope,
    });
    return NextResponse.json({
      opportunities: data.opportunities,
      pipeline: data.pipeline,
      q: q,
      stage: stage,
      tenantId: gated.tenantId,
      bookScope: bookScope,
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
    const data = await createCrmOpportunity({ tenantId: gated.tenantId, write: parsed });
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
