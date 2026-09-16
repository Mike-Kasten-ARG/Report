import { NextResponse } from "next/server";
import { requireCrmAccountsApi } from "../../../lib/crm/accountsAuth";
import { createCrmOpportunity, listCrmOpportunities } from "../../../lib/crm/opportunities";
import { isWriteParseError, parseOpportunityWrite } from "../../../lib/crm/opportunityModel";
import { searchQueryFromParams, stageQueryFromParams } from "../../../lib/crm/opportunityRoutes";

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
    const msg = e && e.message ? String(e.message) : "Failed to load CRM opportunities";
    const missing = /CRM_DATABASE_URL is not set|crm_opportunities was not found|crm_quotes was not found/i.test(msg);
    return NextResponse.json({ error: msg, source: { env: "CRM_DATABASE_URL" } }, { status: missing ? 503 : 500 });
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
    return NextResponse.json(
      { opportunity: data.opportunity, quotes: data.quotes, tenantId: gated.tenantId, source: data.source },
      { status: 201 }
    );
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to create CRM opportunity";
    const missing = /CRM_DATABASE_URL is not set|crm_opportunities was not found/i.test(msg);
    return NextResponse.json({ error: msg, source: { env: "CRM_DATABASE_URL" } }, { status: missing ? 503 : 500 });
  }
}
