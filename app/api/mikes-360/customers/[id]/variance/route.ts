import { NextResponse } from "next/server";
import { requireApiTenantTab } from "../../../../../lib/auth/sessionTenant";
import { scoped360SalesmanFromParams } from "../../../../../lib/mikes360/assemble";
import { customer360Id } from "../../../../../lib/mikes360/customerHref";
import { loadCustomerVariance } from "../../../../../lib/mikes360/loadCustomerVariance";
import { MIKES_360_TAB_ID } from "../../../../../lib/nav/tabs";
import { demoJson } from "../../../../../lib/demo/session";
import { internalErrorResponse } from "../../../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

/**
 * GET /api/mikes-360/customers/[id]/variance
 * Customer 360 in-account YTD vs prior-year YTD (invoice LINE.EXT).
 * Not Invoice Dash rollup — Coder 2 owns /api/invoice/* variance.
 */

export async function GET(request: Request, context: { params: { id: string } }) {
  try {
    const scoped = await requireApiTenantTab(request, MIKES_360_TAB_ID);
    if (!scoped.ok) return scoped.response;
    const { searchParams } = new URL(request.url);
    const customer = customer360Id({
      customer: searchParams.get("customer"),
      customerId: context.params && context.params.id,
    });
    if (!customer) {
      return NextResponse.json({ error: "Customer is required" }, { status: 400 });
    }
    const salesman = scoped360SalesmanFromParams(searchParams, scoped.salesmanScope);
    const data = await loadCustomerVariance({
      request: request,
      companyTag: scoped.companyTag,
      tenantScope: scoped.companyTag ? { tenantTags: [scoped.companyTag] } : null,
      customer: customer,
      salesmanScope: scoped.salesmanScope,
      failClosed: true,
    });
    void salesman;
    return demoJson(data);
  } catch (e: any) {
    return internalErrorResponse(e, "mikes-360/customers/id/variance");
  }
}
