import { serviceApi } from "../../../lib/service/routeHandler";
import { loadServiceDashboard } from "../../../lib/service/dashboardStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const date = new URL(request.url).searchParams.get("date");
  return serviceApi(request, "service/dashboard", async function (auth, sql) {
    return loadServiceDashboard(sql, auth.tenantId, { date: date });
  });
}
