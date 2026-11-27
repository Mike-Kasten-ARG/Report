import { serviceApi } from "../../../../lib/service/routeHandler";
import { deactivateServiceTechnician, updateServiceTechnician } from "../../../../lib/service/settingsStore";
import type { ServiceTechnicianInput } from "../../../../lib/service/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function PATCH(request: Request, ctx: { params: { id: string } }) {
  const id = ctx && ctx.params ? ctx.params.id : "";
  return serviceApi(
    request,
    "service/technicians",
    async function (auth, sql) {
      const body = await request.json().catch(function () {
        return {};
      });
      const technician = await updateServiceTechnician(
        sql,
        auth.tenantId,
        id,
        (body && typeof body === "object" ? body : {}) as Partial<ServiceTechnicianInput>
      );
      return { technician: technician };
    },
    { manage: "technicians" }
  );
}

export async function DELETE(request: Request, ctx: { params: { id: string } }) {
  const id = ctx && ctx.params ? ctx.params.id : "";
  return serviceApi(
    request,
    "service/technicians",
    async function (auth, sql) {
      return deactivateServiceTechnician(sql, auth.tenantId, id);
    },
    { manage: "technicians" }
  );
}
