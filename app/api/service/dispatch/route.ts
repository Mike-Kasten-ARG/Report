import { demoJson } from "../../../lib/demo/session";
import { requireServiceTenant } from "../../../lib/service/auth";
import { serviceClientError, serviceHttpResponse } from "../../../lib/service/db";
import { isTechnicianActor, TECH_FORBIDDEN } from "../../../lib/service/jobsModel";
import { loadBoard } from "../../../lib/service/jobsStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const auth = await requireServiceTenant(request);
    if (!auth.ok) return auth.response;
    if (isTechnicianActor(auth)) {
      throw serviceClientError(403, TECH_FORBIDDEN.dispatch);
    }
    const url = new URL(request.url);
    const data = await loadBoard(auth.tenantId, url.searchParams.get("date"));
    return demoJson(data);
  } catch (e) {
    return serviceHttpResponse(e, "service/dispatch");
  }
}
