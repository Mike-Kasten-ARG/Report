import { demoJson } from "../../../../../lib/demo/session";
import { requireServiceTenant } from "../../../../../lib/service/auth";
import { serviceClientError, serviceHttpResponse } from "../../../../../lib/service/db";
import { isTechnicianActor, isUuid, TECH_FORBIDDEN } from "../../../../../lib/service/jobsModel";
import { actorFromAuth, assignJob } from "../../../../../lib/service/jobsStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request, ctx: { params: { id: string } }) {
  try {
    const auth = await requireServiceTenant(request);
    if (!auth.ok) return auth.response;
    if (isTechnicianActor(auth)) throw serviceClientError(403, TECH_FORBIDDEN.assign);
    const id = ctx.params.id;
    if (!isUuid(id)) return demoJson({ error: "Job not found" }, { status: 404 });
    let body: { technicianId?: string | null; date?: string | null; startHour?: number | null } = {};
    try {
      body = (await request.json()) as typeof body;
    } catch {
      body = {};
    }
    const data = await assignJob(auth.tenantId, id, body, actorFromAuth(auth));
    return demoJson(data);
  } catch (e) {
    return serviceHttpResponse(e, "service/jobs/assign");
  }
}
