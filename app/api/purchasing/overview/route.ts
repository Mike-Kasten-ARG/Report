// @ts-nocheck
import { loadPurchasingOverview } from "../../../lib/purchasingLib";
import { parsePurchasingQuery } from "../../../lib/purchasingQuery";
import { requireApiTenant } from "../../../lib/auth/sessionTenant";
import { demoJson } from "../../../lib/demo/session";
import { resolveDemoPurchasingQuery } from "../../../lib/purchasingDemoQuery";
import { internalErrorResponse } from "../../../lib/http/internalError";
import { restatePurchasingOverview } from "../../../lib/whatIf/purchasing";
import { scenarioFromRequest } from "../../../lib/whatIf/scenario";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const companyTag = scoped.companyTag;
    const q = await resolveDemoPurchasingQuery(
      Object.assign({}, parsePurchasingQuery(request), { companyTag: companyTag })
    );
    const payload = await loadPurchasingOverview(q);
    const scenario = scenarioFromRequest(request);
    return demoJson(scenario ? restatePurchasingOverview(payload, scenario) : payload);
  } catch (e: any) {
    return internalErrorResponse(e, "purchasing/overview");
  }
}
