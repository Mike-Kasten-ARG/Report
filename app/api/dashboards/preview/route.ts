import { NextResponse } from "next/server";
import { requireApiSessionTab } from "../../../lib/auth/sessionTenant";
import { MIKES_BUILDER_TAB_ID } from "../../../lib/nav/tabs";
import {
  askContextFromRequest,
  filtersFromBody,
  normalizeLayout,
  resolveDashboardLayout,
} from "../../../lib/dashboards";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const scoped = await requireApiSessionTab(MIKES_BUILDER_TAB_ID);
    if (!scoped.ok) return scoped.response;
    const body = await request.json().catch(function () {
      return {};
    });
    const layout = normalizeLayout(body && body.layout);
    const filters = filtersFromBody(body);
    const askCtx = askContextFromRequest(request, scoped.tenant.tenantCompanyTag, filters, scoped.tenant.salesmanScope);
    askCtx.allowedTabs = scoped.tenant.allowedTabs;
    askCtx.isMaster = scoped.tenant.isMaster;
    const resolved = await resolveDashboardLayout(layout, askCtx);
    return NextResponse.json({ resolved: resolved, filters: filters });
  } catch (e: any) {
    return internalErrorResponse(e, "dashboards/preview");
  }
}
