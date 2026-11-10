import { NextResponse } from "next/server";
import { crmScopePayload, requireCrmAccountsApi } from "../../../../lib/crm/accountsAuth";
import { listCrmOpportunities } from "../../../../lib/crm/opportunities";
import { buildOpenOpportunitiesDash } from "../../../../lib/crm/opportunitiesDash";
import { crmErrorText, crmRouteStatus } from "../../../../lib/crm/schemaErrors";
import { demoJson } from "../../../../lib/demo/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const gated = await requireCrmAccountsApi(request);
    if (!gated.ok) return gated.response;
    const data = await listCrmOpportunities({
      tenantId: gated.tenantId,
      companyTag: gated.companyTag,
      limit: 500,
      scope: gated.scope,
    });
    const dash = buildOpenOpportunitiesDash(data.opportunities);
    return demoJson(
      {
        dash: dash,
        tenantId: gated.tenantId,
        source: data.source,
        crmScope: crmScopePayload(gated.scope),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (e: any) {
    const msg = crmErrorText(e, "Failed to load open opportunities dash");
    return NextResponse.json({ error: msg, source: { env: "CRM_DATABASE_URL" } }, { status: crmRouteStatus(msg) });
  }
}
