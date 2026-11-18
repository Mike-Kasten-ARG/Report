import { loadDrilldown } from "../../lib/loadDrilldown";
import { querySalesmanScope, requireApiTenantScope } from "../../lib/tenant-scope";
import { demoJson } from "../../lib/demo/session";
import { loadWhatIfScales } from "../../lib/whatIf/loadScales";
import { restateDrilldown } from "../../lib/whatIf/restate";
import { internalErrorResponse } from "../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const data = await loadDrilldown(request, {
      scope: scoped.scope,
      salesmanScope: scoped.scope.mode === "combined" ? null : querySalesmanScope(scoped.scope),
    });
    const scales =
      data &&
      (data.dash === "invoice" || data.dash === "orders" || data.dash === "quotes" || data.dash === "returns")
        ? await loadWhatIfScales(request)
        : null;
    return demoJson(scales ? restateDrilldown(data, scales) : data);
  } catch (e: any) {
    return internalErrorResponse(e, "drilldown");
  }
}
