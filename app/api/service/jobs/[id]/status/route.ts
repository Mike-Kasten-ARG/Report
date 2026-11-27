import { demoJson } from "../../../../../lib/demo/session";
import { requireServiceTenant } from "../../../../../lib/service/auth";
import { serviceHttpResponse } from "../../../../../lib/service/db";
import { isUuid } from "../../../../../lib/service/jobsModel";
import { actorFromAuth, setJobStatus } from "../../../../../lib/service/jobsStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request, ctx: { params: { id: string } }) {
  try {
    const auth = await requireServiceTenant(request);
    if (!auth.ok) return auth.response;
    const id = ctx.params.id;
    if (!isUuid(id)) return demoJson({ error: "Job not found" }, { status: 404 });
    let body: { to?: unknown; reason?: unknown; note?: unknown } = {};
    try {
      body = (await request.json()) as { to?: unknown; reason?: unknown; note?: unknown };
    } catch {
      body = {};
    }
    const data = await setJobStatus(auth.tenantId, id, body.to, actorFromAuth(auth), {
      reason: body.reason == null ? null : String(body.reason),
      note: body.note == null ? null : String(body.note),
    });
    return demoJson(data);
  } catch (e) {
    return serviceHttpResponse(e, "service/jobs/status");
  }
}
