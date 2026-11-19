import { NextResponse } from "next/server";
import { getCrmAccount } from "../../../../lib/crm/accounts";
import { crmScopePayload, requireCrmAccountsApi } from "../../../../lib/crm/accountsAuth";
import { demoJson } from "../../../../lib/demo/session";
import { crmHttpResponse } from "../../../../lib/crm/httpError";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: { id: string } }) {
  try {
    const gated = await requireCrmAccountsApi(request);
    if (!gated.ok) return gated.response;
    const nteCustomerId = decodeURIComponent(String((context.params && context.params.id) || "")).trim();
    if (!nteCustomerId) {
      return NextResponse.json({ error: "nteCustomerId is required" }, { status: 400 });
    }
    const account = await getCrmAccount({
      tenantId: gated.tenantId,
      companyTag: gated.companyTag,
      nteCustomerId: nteCustomerId,
      scope: gated.scope,
    });
    if (!account) {
      return NextResponse.json({ error: "Account not found" }, { status: 404 });
    }
    return demoJson({ account: account, tenantId: gated.tenantId, crmScope: crmScopePayload(gated.scope) });
  } catch (e: any) {
    return crmHttpResponse(e, "crm/accounts/id", { fallback: "Failed to load CRM account" });
  }
}
