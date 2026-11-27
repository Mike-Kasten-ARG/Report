import { demoJson } from "../../../../lib/demo/session";
import { requireServiceTenant } from "../../../../lib/service/auth";
import { serviceHttpResponse } from "../../../../lib/service/db";
import { actorFromAuth, loadFormOptions } from "../../../../lib/service/jobsStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const auth = await requireServiceTenant(request);
    if (!auth.ok) return auth.response;
    const data = await loadFormOptions(auth.tenantId, actorFromAuth(auth));
    return demoJson(data);
  } catch (e) {
    return serviceHttpResponse(e, "service/jobs/form-options");
  }
}
