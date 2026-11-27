import { demoJson } from "../../../lib/demo/session";
import { requireServiceTenant } from "../../../lib/service/auth";
import { actorFromAuth, createJob, listJobs } from "../../../lib/service/jobsStore";
import { isJobStatus, isTechnicianActor, scopedTechId, TECH_FORBIDDEN } from "../../../lib/service/jobsModel";
import { serviceClientError, serviceHttpResponse } from "../../../lib/service/db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const auth = await requireServiceTenant(request);
    if (!auth.ok) return auth.response;
    const url = new URL(request.url);
    const statusRaw = url.searchParams.get("status");
    const status = statusRaw && isJobStatus(statusRaw) ? statusRaw : null;
    const limit = Number(url.searchParams.get("limit") || 500);
    const scope = scopedTechId(auth);
    if (!scope.ok) throw serviceClientError(403, TECH_FORBIDDEN.manage);
    const data = await listJobs(auth.tenantId, { status: status, limit: limit, techId: scope.techId });
    return demoJson(data);
  } catch (e) {
    return serviceHttpResponse(e, "service/jobs");
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireServiceTenant(request);
    if (!auth.ok) return auth.response;
    if (isTechnicianActor(auth)) throw serviceClientError(403, TECH_FORBIDDEN.create);
    let body: unknown = {};
    try {
      body = await request.json();
    } catch {
      body = {};
    }
    const data = await createJob(auth.tenantId, body, actorFromAuth(auth));
    return demoJson(data, { status: 201 });
  } catch (e) {
    return serviceHttpResponse(e, "service/jobs");
  }
}
