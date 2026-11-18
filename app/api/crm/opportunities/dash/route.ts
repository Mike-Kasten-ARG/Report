import { NextResponse } from "next/server";
import { crmScopePayload, requireCrmAccountsApi } from "../../../../lib/crm/accountsAuth";
import { listCrmOpportunities } from "../../../../lib/crm/opportunities";
import { buildOpenOpportunitiesDash } from "../../../../lib/crm/opportunitiesDash";
import { demoJson } from "../../../../lib/demo/session";
import { crmHttpResponse } from "../../../../lib/crm/httpError";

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
    return crmHttpResponse(e, "crm/opportunities/dash", { fallback: "Failed to load open opportunities dash", extra: { source: { env: "CRM_DATABASE_URL" } } });
  }
}
