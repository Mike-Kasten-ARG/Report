import { NextResponse } from "next/server";
import { requireCrmAccountsApi } from "../../../../lib/crm/accountsAuth";
import { listCrmOpportunities } from "../../../../lib/crm/opportunities";
import { buildOpenOpportunitiesDash } from "../../../../lib/crm/opportunitiesDash";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    const gated = await requireCrmAccountsApi();
    if (!gated.ok) return gated.response;
    const data = await listCrmOpportunities({ tenantId: gated.tenantId, limit: 500 });
    const dash = buildOpenOpportunitiesDash(data.opportunities);
    return NextResponse.json(
      {
        dash: dash,
        tenantId: gated.tenantId,
        source: data.source,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to load open opportunities dash";
    const missing = /CRM_DATABASE_URL is not set|crm_opportunities was not found|crm_quotes was not found/i.test(msg);
    return NextResponse.json({ error: msg, source: { env: "CRM_DATABASE_URL" } }, { status: missing ? 503 : 500 });
  }
}
