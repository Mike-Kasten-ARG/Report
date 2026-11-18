import { NextResponse } from "next/server";
import { crmScopePayload, requireCrmAccountsApi } from "../../../lib/crm/accountsAuth";
import { writeCrmAuditEvent, CRM_AUDIT_EVENT_TYPES } from "../../../lib/crm/auditWrite";
import { CRM_QUOTES_FULL_LIMIT, CRM_QUOTES_LITE_LIMIT, parseLiteFlag } from "../../../lib/crm/chromeLoad";
import { createCrmQuote, getCrmOpportunity, listCrmQuotes } from "../../../lib/crm/opportunities";
import { isWriteParseError, parseQuoteWrite } from "../../../lib/crm/opportunityModel";
import { crmOpportunityHref, ownerFilterFromParams, quoteStatusFromParams, searchQueryFromParams } from "../../../lib/crm/opportunityRoutes";
import { emptyWarehouseQuoteSummary } from "../../../lib/crm/quoteConversion";
import { quoteMatchesOwnerFilter } from "../../../lib/crm/ownerFilters";
import { scopeForOwnerFilter } from "../../../lib/crm/rolePreviewApply";
import { crmErrorText, crmRouteStatus } from "../../../lib/crm/schemaErrors";
import { demoJson } from "../../../lib/demo/session";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const gated = await requireCrmAccountsApi(request);
    if (!gated.ok) return gated.response;
    const { searchParams } = new URL(request.url);
    const q = searchQueryFromParams({ q: searchParams.get("q") || "" });
    const status = quoteStatusFromParams({ status: searchParams.get("status") || "" });
    const owner = ownerFilterFromParams(searchParams);
    const opportunityId = String(searchParams.get("opportunityId") || searchParams.get("opportunity_id") || "").trim();
    const lite = parseLiteFlag(searchParams.get("lite"));
    const narrowed = await scopeForOwnerFilter(gated.scope, owner, {
      tenantId: gated.tenantId,
      companyTag: gated.companyTag,
    });
    const listOpts = {
      tenantId: gated.tenantId,
      companyTag: gated.companyTag,
      q: q,
      status: status || null,
      opportunityId: opportunityId || null,
      limit: lite ? CRM_QUOTES_LITE_LIMIT : CRM_QUOTES_FULL_LIMIT,
      skipSummary: lite,
      scope: gated.scope,
      owner: owner,
      assignedNums: narrowed.assignedNums,
    };
    if (owner) listOpts.scope = narrowed.scope;
    const data = await listCrmQuotes(listOpts);
    if (owner) {
      data.quotes = data.quotes.filter(function (quote) {
        return quoteMatchesOwnerFilter(quote, owner, narrowed.assignedNums);
      });
    }
    const summary = data.source && data.source.summary;
    return demoJson({
      quotes: data.quotes,
      q: q,
      status: status,
      owner: owner,
      opportunityId: opportunityId,
      tenantId: gated.tenantId,
      lite: lite,
      truncated: !!(data.source && data.source.truncated),
      summary: summary || emptyWarehouseQuoteSummary(),
      source: data.source,
      crmScope: crmScopePayload(gated.scope),
    });
  } catch (e: any) {
    const msg = crmErrorText(e, "Failed to load CRM quotes");
    const status = crmRouteStatus(msg);
    if (status === 503 || status < 500) {
      return NextResponse.json({ error: msg, source: { env: "CRM_DATABASE_URL" } }, { status: status });
    }
    return internalErrorResponse(e, "crm/quotes");
  }
}

export async function POST(request: Request) {
  try {
    const gated = await requireCrmAccountsApi(request);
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
    const parent = await getCrmOpportunity({
      tenantId: gated.tenantId,
      companyTag: gated.companyTag,
      opportunityId: parsed.opportunityId,
      scope: gated.scope,
    });
    if (!parent) {
      return NextResponse.json({ error: "Opportunity not found" }, { status: 400 });
    }
    if (!parsed.nteCustomerId) parsed.nteCustomerId = parent.opportunity.nteCustomerId;
    const quote = await createCrmQuote({
      tenantId: gated.tenantId,
      companyTag: gated.companyTag,
      write: parsed,
      actorId: gated.userId,
      actorLabel: gated.username,
    });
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
    return demoJson({ quote: quote, tenantId: gated.tenantId }, { status: 201 });
  } catch (e: any) {
    const msg = crmErrorText(e, "Failed to create CRM quote");
    const status = crmRouteStatus(msg);
    if (status === 503 || status < 500) {
      return NextResponse.json({ error: msg, source: { env: "CRM_DATABASE_URL" } }, { status: status });
    }
    return internalErrorResponse(e, "crm/quotes");
  }
}
