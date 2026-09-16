import { NextResponse } from "next/server";
import { requireCrmAccountsApi } from "../../../../lib/crm/accountsAuth";
import { getCrmOpportunity, updateCrmOpportunityStage } from "../../../../lib/crm/opportunities";
import { isCrmOpportunityStage, parseOpportunityStage } from "../../../../lib/crm/opportunityModel";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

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
    const msg = e && e.message ? String(e.message) : "Failed to load CRM opportunity";
    const missing = /CRM_DATABASE_URL is not set|crm_opportunities was not found|crm_quotes was not found/i.test(msg);
    return NextResponse.json({ error: msg, source: { env: "CRM_DATABASE_URL" } }, { status: missing ? 503 : 500 });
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
    const rawStage = body && typeof body === "object" ? (body as { stage?: unknown }).stage : null;
    if (rawStage == null || String(rawStage).trim() === "") {
      return NextResponse.json({ error: "stage is required" }, { status: 400 });
    }
    const stage = parseOpportunityStage(rawStage);
    if (!isCrmOpportunityStage(stage)) {
      return NextResponse.json({ error: "Invalid stage" }, { status: 400 });
    }
    const data = await updateCrmOpportunityStage({
      tenantId: gated.tenantId,
      opportunityId: opportunityId,
      stage: stage,
    });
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
    const msg = e && e.message ? String(e.message) : "Failed to update CRM opportunity";
    const missing = /CRM_DATABASE_URL is not set|crm_opportunities was not found/i.test(msg);
    return NextResponse.json({ error: msg, source: { env: "CRM_DATABASE_URL" } }, { status: missing ? 503 : 500 });
  }
}
