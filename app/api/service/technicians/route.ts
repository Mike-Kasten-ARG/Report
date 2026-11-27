import { serviceApi } from "../../../lib/service/routeHandler";
import { createServiceTechnician, listServiceTechnicians } from "../../../lib/service/settingsStore";
import type { ServiceTechnicianInput } from "../../../lib/service/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  return serviceApi(request, "service/technicians", async function (auth, sql) {
    return { technicians: await listServiceTechnicians(sql, auth.tenantId) };
  });
}

export async function POST(request: Request) {
  return serviceApi(
    request,
    "service/technicians",
    async function (auth, sql) {
      const body = await request.json().catch(function () {
        return {};
      });
      const technician = await createServiceTechnician(
        sql,
        auth.tenantId,
        (body && typeof body === "object" ? body : {}) as ServiceTechnicianInput
      );
      return { technician: technician };
    },
    { manage: "technicians" }
  );
}
