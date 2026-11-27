import { demoJson } from "../../../../lib/demo/session";
import { requireServiceTenant } from "../../../../lib/service/auth";
import { serviceHttpResponse } from "../../../../lib/service/db";
import { actorFromAuth, loadMyDay } from "../../../../lib/service/jobsStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const auth = await requireServiceTenant(request);
    if (!auth.ok) return auth.response;
    const url = new URL(request.url);
    const data = await loadMyDay(auth.tenantId, {
      date: url.searchParams.get("date"),
      tech: url.searchParams.get("tech"),
      actor: actorFromAuth(auth),
    });
    return demoJson(data);
  } catch (e) {
    return serviceHttpResponse(e, "service/jobs/my-day");
  }
}
