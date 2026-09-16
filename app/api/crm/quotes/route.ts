import { NextResponse } from "next/server";
import { requireCrmAccountsApi } from "../../../lib/crm/accountsAuth";
import { writeCrmAuditEvent, CRM_AUDIT_EVENT_TYPES } from "../../../lib/crm/auditWrite";
import { createCrmQuote, getCrmOpportunity, listCrmQuotes } from "../../../lib/crm/opportunities";
import { isWriteParseError, parseQuoteWrite } from "../../../lib/crm/opportunityModel";
import { crmOpportunityHref, searchQueryFromParams } from "../../../lib/crm/opportunityRoutes";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const gated = await requireCrmAccountsApi();
    if (!gated.ok) return gated.response;
    const { searchParams } = new URL(request.url);
    const q = searchQueryFromParams({ q: searchParams.get("q") || "" });
    const opportunityId = String(searchParams.get("opportunityId") || searchParams.get("opportunity_id") || "").trim();
    const data = await listCrmQuotes({
      tenantId: gated.tenantId,
      q: q,
      opportunityId: opportunityId || null,
    });
    return NextResponse.json({
      quotes: data.quotes,
      q: q,
      opportunityId: opportunityId,
      tenantId: gated.tenantId,
      source: data.source,
    });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to load CRM quotes";
    const missing = /CRM_DATABASE_URL is not set|crm_quotes was not found|crm_opportunities was not found/i.test(msg);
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
    const parsed = parseQuoteWrite(body);
    if (isWriteParseError(parsed)) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }
    if (!parsed.opportunityId) {
      return NextResponse.json({ error: "opportunityId is required" }, { status: 400 });
    }
    const parent = await getCrmOpportunity({ tenantId: gated.tenantId, opportunityId: parsed.opportunityId });
    if (!parent) {
      return NextResponse.json({ error: "Opportunity not found" }, { status: 400 });
    }
    if (!parsed.nteCustomerId) parsed.nteCustomerId = parent.opportunity.nteCustomerId;
    const quote = await createCrmQuote({ tenantId: gated.tenantId, write: parsed });
    await writeCrmAuditEvent({
      tenantId: gated.tenantId,
      actorId: gated.userId,
      actorLabel: gated.username,
      eventType: CRM_AUDIT_EVENT_TYPES.quoteCreated,
      entityType: "quote",
      entityId: quote.id,
      entityHref: quote.opportunityHref || crmOpportunityHref(quote.opportunityId),
      summary: "Created quote " + (quote.quoteNumber || quote.name || quote.id),
      metadata: {
        opportunityId: quote.opportunityId,
        amount: quote.amount,
        status: quote.status,
      },
    });
    return NextResponse.json({ quote: quote, tenantId: gated.tenantId }, { status: 201 });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to create CRM quote";
    const missing = /CRM_DATABASE_URL is not set|crm_quotes was not found|crm_opportunities was not found/i.test(msg);
    return NextResponse.json({ error: msg, source: { env: "CRM_DATABASE_URL" } }, { status: missing ? 503 : 500 });
  }
}
