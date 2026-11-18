import { NextResponse } from "next/server";
import { getCrmAccount } from "../../../../../lib/crm/accounts";
import { requireCrmAccountsApi } from "../../../../../lib/crm/accountsAuth";
import { crmCollectionsCustomerId } from "../../../../../lib/crm/collectionsBridge";
import { crmErrorText, crmRouteStatus } from "../../../../../lib/crm/schemaErrors";
import { loadCustomerVariance } from "../../../../../lib/mikes360/loadCustomerVariance";
import { demoJson } from "../../../../../lib/demo/session";
import { internalErrorResponse } from "../../../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

/**
 * GET /api/crm/accounts/[id]/variance
 * CRM Account detail — same customer variance helper as Mike's 360.
 * [id] is nteCustomerId; invoice cust_num comes from inform_customer_id.
 * Not Invoice Dash rollup — Coder 2 owns /api/invoice/* variance.
 */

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
    const customer = crmCollectionsCustomerId(account);
    if (!customer) {
      return NextResponse.json(
        { error: "Variance needs inform_customer_id / cust_num on this account" },
        { status: 400 }
      );
    }
    const companyTag = String(gated.companyTag || "").trim();
    if (!companyTag) {
      return NextResponse.json({ error: "Select a tenant" }, { status: 403 });
    }
    const data = await loadCustomerVariance({
      request: request,
      companyTag: companyTag,
      tenantScope: companyTag ? { tenantTags: [companyTag] } : null,
      customer: customer,
    });
    if (account.name && !data.customerName) {
      data.customerName = account.name;
    } else if (account.name && data.customerName === customer) {
      data.customerName = account.name;
    }
    return demoJson(data);
  } catch (e: any) {
    const msg = crmErrorText(e, "Failed to load account variance");
    const __status = crmRouteStatus(msg);
    if (__status === 503 || __status < 500) {
      return NextResponse.json({ error: msg }, { status: __status });
    }
    return internalErrorResponse(e, 'crm/accounts/id/variance');
  }
}
