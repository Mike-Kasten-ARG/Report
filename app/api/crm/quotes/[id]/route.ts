import { NextResponse } from "next/server";
import { crmScopePayload, requireCrmAccountsApi } from "../../../../lib/crm/accountsAuth";
import { getCrmQuote, updateCrmQuote } from "../../../../lib/crm/opportunities";
import { isWriteParseError, parseQuoteWrite } from "../../../../lib/crm/opportunityModel";
import { crmErrorText, crmRouteStatus } from "../../../../lib/crm/schemaErrors";
import { demoJson } from "../../../../lib/demo/session";
import { internalErrorResponse } from "../../../../lib/http/internalError";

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
        : key === "opportunity_id"
          ? "opportunityId"
          : key === "quote_number"
            ? "quoteNumber"
            : key === "valid_until"
              ? "validUntil"
              : key;
    if (!seen[mapped]) {
      seen[mapped] = true;
      out.push(mapped);
    }
  }
  return out;
}

export async function GET(request: Request, context: { params: { id: string } }) {
  try {
    const gated = await requireCrmAccountsApi(request);
    if (!gated.ok) return gated.response;
    const quoteId = decodeURIComponent(String((context.params && context.params.id) || "")).trim();
    if (!quoteId) {
      return NextResponse.json({ error: "quoteId is required" }, { status: 400 });
    }
    const data = await getCrmQuote({
      tenantId: gated.tenantId,
      companyTag: gated.companyTag,
      quoteId: quoteId,
      scope: gated.scope,
    });
    if (!data) {
      return NextResponse.json({ error: "Quote not found" }, { status: 404 });
    }
    return demoJson({
      quote: data.quote,
      lines: data.detail ? data.detail.lines : [],
      bookedSo: data.detail ? data.detail.bookedSo : null,
      tenantId: gated.tenantId,
      source: data.source,
      crmScope: crmScopePayload(gated.scope),
    });
  } catch (e: any) {
    const msg = crmErrorText(e, "Failed to load CRM quote");
    const __status = crmRouteStatus(msg);
    if (__status === 503 || __status < 500) {
      return NextResponse.json({ error: msg, source: { env: "CRM_DATABASE_URL" } }, { status: __status });
    }
    return internalErrorResponse(e, 'crm/quotes/id');
  }
}

export async function PATCH(request: Request, context: { params: { id: string } }) {
  try {
    const gated = await requireCrmAccountsApi(request);
    if (!gated.ok) return gated.response;
    const quoteId = decodeURIComponent(String((context.params && context.params.id) || "")).trim();
    if (!quoteId) {
      return NextResponse.json({ error: "quoteId is required" }, { status: 400 });
    }
    const body = await request.json().catch(function () {
      return null;
    });
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid body" }, { status: 400 });
    }
    const parsed = parseQuoteWrite(body, { requireOpportunity: false });
    if (isWriteParseError(parsed)) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }
    const fields = bodyFields(body as Record<string, unknown>);
    if (!fields.length) {
      return NextResponse.json({ error: "No fields to update" }, { status: 400 });
    }
    const existing = await getCrmQuote({
      tenantId: gated.tenantId,
      companyTag: gated.companyTag,
      quoteId: quoteId,
      scope: gated.scope,
    });
    if (!existing) {
      return NextResponse.json({ error: "Quote not found" }, { status: 404 });
    }
    const quote = await updateCrmQuote({
      tenantId: gated.tenantId,
      companyTag: gated.companyTag,
      quoteId: quoteId,
      patch: parsed,
      fields: fields,
      scope: gated.scope,
    });
    if (!quote) {
      return NextResponse.json({ error: "Quote not found" }, { status: 404 });
    }
    return demoJson({ quote: quote, tenantId: gated.tenantId });
  } catch (e: any) {
    const msg = crmErrorText(e, "Failed to update CRM quote");
    const __status = crmRouteStatus(msg);
    if (__status === 503 || __status < 500) {
      return NextResponse.json({ error: msg, source: { env: "CRM_DATABASE_URL" } }, { status: __status });
    }
    return internalErrorResponse(e, 'crm/quotes/id');
  }
}
