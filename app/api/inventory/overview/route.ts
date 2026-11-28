import { buildOverview, loadInventoryBundle } from "../../../lib/inventoryLib";
import { parseInventoryQuery } from "../../../lib/inventoryQuery";
import { requireApiTenant } from "../../../lib/auth/sessionTenant";
import { resolveDemoInventoryQuery } from "../../../lib/demo/resolveIdentityFilter";
import { demoJson } from "../../../lib/demo/session";
import { restateInventoryOverview } from "../../../lib/whatIf/inventory";
import { scenarioFromRequest } from "../../../lib/whatIf/scenario";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const companyTag = scoped.companyTag;
    const q = await resolveDemoInventoryQuery(Object.assign({}, parseInventoryQuery(request), { companyTag: companyTag }));
    const bundle = await loadInventoryBundle(companyTag);
    const payload = buildOverview(bundle, q);
    const scenario = scenarioFromRequest(request);
    return demoJson(scenario ? restateInventoryOverview(payload, scenario) : payload);
  } catch (e: any) {
    return internalErrorResponse(e, "inventory/overview");
  }
}
