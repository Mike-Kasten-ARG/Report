import { NextResponse } from "next/server";
import { requireCrmAccountsApi } from "../../../lib/crm/accountsAuth";
import { listCrmQuotes } from "../../../lib/crm/opportunities";
import { searchQueryFromParams } from "../../../lib/crm/opportunityRoutes";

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
