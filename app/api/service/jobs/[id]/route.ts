import { demoJson } from "../../../../lib/demo/session";
import { requireServiceTenant } from "../../../../lib/service/auth";
import { serviceHttpResponse } from "../../../../lib/service/db";
import { isTechnicianActor, isUuid } from "../../../../lib/service/jobsModel";
import { actorFromAuth, getJobDetail, updateJob } from "../../../../lib/service/jobsStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request, ctx: { params: { id: string } }) {
  try {
    const auth = await requireServiceTenant(request);
    if (!auth.ok) return auth.response;
    const id = ctx.params.id;
    if (!isUuid(id)) return demoJson({ error: "Job not found" }, { status: 404 });
    const techId = isTechnicianActor(auth) ? auth.techId : null;
    const data = await getJobDetail(auth.tenantId, id, { techId: techId });
    if (!data) return demoJson({ error: "Job not found" }, { status: 404 });
    return demoJson(data);
  } catch (e) {
    return serviceHttpResponse(e, "service/jobs/id");
  }
}

export async function PATCH(request: Request, ctx: { params: { id: string } }) {
  try {
    const auth = await requireServiceTenant(request);
    if (!auth.ok) return auth.response;
    const id = ctx.params.id;
    if (!isUuid(id)) return demoJson({ error: "Job not found" }, { status: 404 });
    let body: unknown = {};
    try {
      body = await request.json();
    } catch {
      body = {};
    }
    const data = await updateJob(auth.tenantId, id, body, actorFromAuth(auth));
    return demoJson(data);
  } catch (e) {
    return serviceHttpResponse(e, "service/jobs/id");
  }
}
