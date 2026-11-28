import { loadPurchasingOverview } from "../../../../lib/purchasingLib";
import { parsePurchasingQuery } from "../../../../lib/purchasingQuery";
import { requireApiTenant } from "../../../../lib/auth/sessionTenant";
import { demoJson } from "../../../../lib/demo/session";
import { resolveDemoPurchasingQuery } from "../../../../lib/purchasingDemoQuery";
import { internalErrorResponse } from "../../../../lib/http/internalError";
import { restatePurchasingOverview } from "../../../../lib/whatIf/purchasing";
import { scenarioFromRequest } from "../../../../lib/whatIf/scenario";

export const dynamic = "force-dynamic";
export const maxDuration = 15;
export const runtime = "nodejs";

/** Isolated first-paint lambda: open/YTD/overdue KPIs only. */
export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const companyTag = scoped.companyTag;
    const q = await resolveDemoPurchasingQuery(
      Object.assign({}, parsePurchasingQuery(request), { companyTag: companyTag })
    );
    const payload = await loadPurchasingOverview(q, { coreOnly: true });
    const scenario = scenarioFromRequest(request);
    return demoJson(scenario ? restatePurchasingOverview(payload, scenario) : payload);
  } catch (e: any) {
    return internalErrorResponse(e, "purchasing/overview/core");
  }
}
