import { NextResponse } from "next/server";
import { crmScopePayload, requireCrmAccountsApi } from "../../../../lib/crm/accountsAuth";
import { loadOpenOpportunitiesDash } from "../../../../lib/crm/opportunitiesDashLoad";
import { crmErrorText, crmRouteStatus } from "../../../../lib/crm/schemaErrors";
import { demoJson } from "../../../../lib/demo/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    const gated = await requireCrmAccountsApi();
    if (!gated.ok) return gated.response;
    const data = await loadOpenOpportunitiesDash({ tenantId: gated.tenantId, scope: gated.scope });
    return demoJson(
      {
        dash: data.dash,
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
