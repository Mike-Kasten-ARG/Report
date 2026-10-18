import { NextResponse } from "next/server";
import { querySalesmanScope, requireApiTenantScope } from "../../../lib/tenant-scope";
import { demoJson } from "../../../lib/demo/session";
import { loadExecutiveOverviewCore } from "../../../lib/executiveOverviewCore";

export const dynamic = "force-dynamic";
export const maxDuration = 15;
export const runtime = "nodejs";

/**
 * Isolated first-paint lambda. Do not import inventory / purchasing / predictive
 * modules from this file — Next traces those into the serverless bundle.
 */
export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const scope = scoped.scope;
    const payload = await loadExecutiveOverviewCore({
      request: request,
      companyTag: scope.primary.tag,
      scope: scope,
      salesmanScope: querySalesmanScope(scope, scoped.tenant ? scoped.tenant.salesmanScope : undefined),
    });
    return demoJson(payload);
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
