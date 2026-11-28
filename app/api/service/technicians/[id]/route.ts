import { NextResponse } from "next/server";
import { AUDIT_ACTIONS } from "../../../../lib/audit/actions";
import { auditActorFromTenant, writeAuditEvent } from "../../../../lib/audit/write";
import {
  attachViewCostMarginFlags,
  clearViewCostMarginOverride,
  setViewCostMarginOverride,
  techniciansWriteError,
} from "../../../../lib/service/costMarginAccess";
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
      const patch = (body && typeof body === "object" ? body : {}) as Partial<ServiceTechnicianInput>;
      const blocked = await techniciansWriteError(auth, sql, id, patch.userId);
      if (blocked) return NextResponse.json({ error: blocked }, { status: 403 });
      const technician = await updateServiceTechnician(sql, auth.tenantId, id, patch);
      if (Object.prototype.hasOwnProperty.call(patch, "viewCostMargin")) {
        if (!technician.userId) {
          /* unlinked techs have no membership row to store an override */
        } else if (patch.viewCostMargin == null) {
          await clearViewCostMarginOverride(sql, auth.tenantId, technician.userId);
        } else {
          await setViewCostMarginOverride(sql, auth.tenantId, technician.userId, !!patch.viewCostMargin);
        }
      }
      const flagged = (await attachViewCostMarginFlags(sql, auth.tenantId, [technician]))[0] || technician;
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
        after: flagged,
      });
      return { technician: flagged };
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
      const blocked = await techniciansWriteError(auth, sql, id);
      if (blocked) return NextResponse.json({ error: blocked }, { status: 403 });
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
