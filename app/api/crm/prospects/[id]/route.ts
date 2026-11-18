import { NextResponse } from "next/server";
import { requireCrmAccountsApi } from "../../../../lib/crm/accountsAuth";
import { getCrmProspect } from "../../../../lib/crm/prospects";
import { crmErrorText, crmRouteStatus } from "../../../../lib/crm/schemaErrors";
import { demoJson } from "../../../../lib/demo/session";
import { internalErrorResponse } from "../../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request, context: { params: { id: string } }) {
  try {
    const gated = await requireCrmAccountsApi(request);
    if (!gated.ok) return gated.response;
    const prospectId = decodeURIComponent(String((context.params && context.params.id) || "")).trim();
    if (!prospectId) {
      return NextResponse.json({ error: "prospectId is required" }, { status: 400 });
    }
    const data = await getCrmProspect({ tenantId: gated.tenantId, prospectId: prospectId });
    if (!data) {
      return NextResponse.json({ error: "Prospect not found" }, { status: 404 });
    }
    return demoJson({
      prospect: data.prospect,
      storage: data.storage,
      tenantId: gated.tenantId,
      source: data.source,
    });
  } catch (e: any) {
    const msg = crmErrorText(e, "Failed to load CRM prospect");
    const __status = crmRouteStatus(msg);
    if (__status === 503 || __status < 500) {
      return NextResponse.json(
        { error: msg, source: { env: "CRM_DATABASE_URL", storage: "crm_prospects" } },
        { status: __status }
      );
    }
    return internalErrorResponse(e, "crm/prospects/id");
  }
}
