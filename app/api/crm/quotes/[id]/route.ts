import { NextResponse } from "next/server";
import { requireCrmAccountsApi } from "../../../../lib/crm/accountsAuth";
import { getCrmQuote, updateCrmQuote } from "../../../../lib/crm/opportunities";
import { isWriteParseError, parseQuoteWrite } from "../../../../lib/crm/opportunityModel";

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

export async function GET(_request: Request, context: { params: { id: string } }) {
  try {
    const gated = await requireCrmAccountsApi();
    if (!gated.ok) return gated.response;
    const quoteId = decodeURIComponent(String((context.params && context.params.id) || "")).trim();
    if (!quoteId) {
      return NextResponse.json({ error: "quoteId is required" }, { status: 400 });
    }
    const data = await getCrmQuote({ tenantId: gated.tenantId, quoteId: quoteId });
    if (!data) {
      return NextResponse.json({ error: "Quote not found" }, { status: 404 });
    }
    return NextResponse.json({ quote: data.quote, tenantId: gated.tenantId, source: data.source });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to load CRM quote";
    const missing = /CRM_DATABASE_URL is not set|crm_quotes was not found|crm_opportunities was not found/i.test(msg);
    return NextResponse.json({ error: msg, source: { env: "CRM_DATABASE_URL" } }, { status: missing ? 503 : 500 });
  }
}

export async function PATCH(request: Request, context: { params: { id: string } }) {
  try {
    const gated = await requireCrmAccountsApi();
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
    const quote = await updateCrmQuote({
      tenantId: gated.tenantId,
      quoteId: quoteId,
      patch: parsed,
      fields: fields,
    });
    if (!quote) {
      return NextResponse.json({ error: "Quote not found" }, { status: 404 });
    }
    return NextResponse.json({ quote: quote, tenantId: gated.tenantId });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to update CRM quote";
    const missing = /CRM_DATABASE_URL is not set|crm_quotes was not found/i.test(msg);
    return NextResponse.json({ error: msg, source: { env: "CRM_DATABASE_URL" } }, { status: missing ? 503 : 500 });
  }
}
