import { demoJson } from "../../../../../lib/demo/session";
import { requireServiceTenant } from "../../../../../lib/service/auth";
import { serviceHttpResponse } from "../../../../../lib/service/db";
import { isTechnicianActor, isUuid } from "../../../../../lib/service/jobsModel";
import { listJobEvents } from "../../../../../lib/service/jobsStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request, ctx: { params: { id: string } }) {
  try {
    const auth = await requireServiceTenant(request);
    if (!auth.ok) return auth.response;
    const id = ctx.params.id;
    if (!isUuid(id)) return demoJson({ error: "Job not found" }, { status: 404 });
    const techId = isTechnicianActor(auth) ? auth.techId : null;
    const data = await listJobEvents(auth.tenantId, id, { techId: techId });
    return demoJson(data);
  } catch (e) {
    return serviceHttpResponse(e, "service/jobs/events");
  }
}
