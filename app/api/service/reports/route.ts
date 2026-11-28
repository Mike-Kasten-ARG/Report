import { serviceApi } from "../../../lib/service/routeHandler";
import { loadServiceReports } from "../../../lib/service/reportsStore";
import { requireOfficeOnly } from "../../../lib/service/techScope";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  return serviceApi(request, "service/reports", async function (auth, sql) {
    await requireOfficeOnly(auth);
    return loadServiceReports(sql, auth.tenantId, { from: params.get("from"), to: params.get("to") });
  });
}
