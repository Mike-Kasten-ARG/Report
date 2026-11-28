import { loadBackorders } from "../../../lib/opsLib";
import { parseOpsQuery } from "../../../lib/opsQuery";
import { requireApiTenant } from "../../../lib/auth/sessionTenant";
import { demoJson } from "../../../lib/demo/session";
import { resolveDemoOpsQuery } from "../../../lib/demo/resolveIdentityFilter";
import { internalErrorResponse } from "../../../lib/http/internalError";
import { restateOpsBackorders } from "../../../lib/whatIf/operations";
import { scenarioFromRequest } from "../../../lib/whatIf/scenario";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const companyTag = scoped.companyTag;
    const q = await resolveDemoOpsQuery(
      Object.assign({}, parseOpsQuery(request, scoped.salesmanScope), { companyTag: companyTag })
    );
    const payload = await loadBackorders(q);
    const scenario = scenarioFromRequest(request);
    return demoJson(scenario ? restateOpsBackorders(payload, scenario) : payload);
  } catch (e: any) {
    return internalErrorResponse(e, "ops/backorders");
  }
}
