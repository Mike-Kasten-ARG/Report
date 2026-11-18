import { NextResponse } from "next/server";
import { crmScopePayload, requireCrmAccountsApi } from "../../../../lib/crm/accountsAuth";
import { listCrmOpportunities } from "../../../../lib/crm/opportunities";
import { buildOpenOpportunitiesDash } from "../../../../lib/crm/opportunitiesDash";
import { crmErrorText, crmRouteStatus } from "../../../../lib/crm/schemaErrors";
import { demoJson } from "../../../../lib/demo/session";
import { internalErrorResponse } from "../../../../lib/http/internalError";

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
    {
      const __status = crmRouteStatus(msg);
      if (__status === 503 || __status < 500) {
        return NextResponse.json({ error: msg, source: { env: "CRM_DATABASE_URL" } }, { status: __status });
      }
      return internalErrorResponse(e, "crm/opportunities/dash");
    }
  }
}
