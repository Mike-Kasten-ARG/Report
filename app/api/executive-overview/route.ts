import { NextResponse } from "next/server";
import { querySalesmanScope, requireApiTenantScope } from "../../lib/tenant-scope";
import { demoJson } from "../../lib/demo/session";
import { executiveOverviewLoadMode, loadExecutiveOverview } from "../../lib/executiveOverview";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const scope = scoped.scope;
    const url = new URL(request.url);
    const mode = executiveOverviewLoadMode(url.searchParams);
    const skipNarrative = url.searchParams.get("skipNarrative") === "1";
    const payload = await loadExecutiveOverview({
      request: request,
      companyTag: scope.primary.tag,
      scope: scope,
      allowedTabs: scoped.tenant ? scoped.tenant.allowedTabs : null,
      isMaster: scoped.tenant ? scoped.tenant.isMaster : true,
      mode: mode,
      skipNarrative: skipNarrative,
      salesmanScope: querySalesmanScope(scope, scoped.tenant ? scoped.tenant.salesmanScope : undefined),
    });
    return demoJson(payload);
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
