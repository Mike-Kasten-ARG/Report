import { AUDIT_ACTIONS } from "../../../../lib/audit/actions";
import { auditActorFromTenant, writeAuditEvent } from "../../../../lib/audit/write";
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
        action: AUDIT_ACTIONS.SERVICE_TECHNICIAN_UPDATE,
        entityType: "service_technician",
        entityId: technician.id,
        summary: "Updated technician " + technician.name,
        after: technician,
      });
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
      const result = await deactivateServiceTechnician(sql, auth.tenantId, id);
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
        action: AUDIT_ACTIONS.SERVICE_TECHNICIAN_DELETE,
        entityType: "service_technician",
        entityId: id,
        summary: "Deactivated technician",
        after: result,
      });
      return result;
    },
    { manage: "technicians" }
  );
}
