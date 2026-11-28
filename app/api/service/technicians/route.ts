import { AUDIT_ACTIONS } from "../../../lib/audit/actions";
import { auditActorFromTenant, writeAuditEvent } from "../../../lib/audit/write";
import { serviceApi } from "../../../lib/service/routeHandler";
import { createServiceTechnician, listServiceTechnicians } from "../../../lib/service/settingsStore";
import { requireOfficeOnly } from "../../../lib/service/techScope";
import type { ServiceTechnicianInput } from "../../../lib/service/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  return serviceApi(request, "service/technicians", async function (auth, sql) {
    await requireOfficeOnly(auth);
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
      const actor = auditActorFromTenant({
        userId: auth.userId,
        username: auth.username,
        tenantId: auth.tenantId,
      });
      await writeAuditEvent({
        request: request,
        tenantId: actor.tenantId,
        actorUserId: actor.actorUserId,
        actorUsername: actor.actorUsername,
        action: AUDIT_ACTIONS.SERVICE_TECHNICIAN_CREATE,
        entityType: "service_technician",
        entityId: technician.id,
        summary: "Created technician " + technician.name,
        after: technician,
      });
      return { technician: technician };
    },
    { manage: "technicians" }
  );
}
