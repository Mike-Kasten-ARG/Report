import { serviceApi } from "../../../lib/service/routeHandler";
import { loadServiceDashboard } from "../../../lib/service/dashboardStore";
import { requireOfficeOnly } from "../../../lib/service/techScope";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const date = new URL(request.url).searchParams.get("date");
  return serviceApi(request, "service/dashboard", async function (auth, sql) {
    await requireOfficeOnly(auth);
    return loadServiceDashboard(sql, auth.tenantId, { date: date });
  });
}
