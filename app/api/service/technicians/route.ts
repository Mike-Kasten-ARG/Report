import { NextResponse } from "next/server";
import { AUDIT_ACTIONS } from "../../../lib/audit/actions";
import { auditActorFromTenant, writeAuditEvent } from "../../../lib/audit/write";
import {
  actorCanToggleCostMargin,
  attachViewCostMarginFlags,
  setViewCostMarginOverride,
  techniciansWriteError,
} from "../../../lib/service/costMarginAccess";
import { serviceApi } from "../../../lib/service/routeHandler";
import { createServiceTechnician, listServiceTechnicians } from "../../../lib/service/settingsStore";
import { requireOfficeOnly } from "../../../lib/service/techScope";
import type { ServiceTechnicianInput } from "../../../lib/service/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  return serviceApi(request, "service/technicians", async function (auth, sql) {
    await requireOfficeOnly(auth);
    const technicians = await listServiceTechnicians(sql, auth.tenantId);
    if (!(await actorCanToggleCostMargin(auth, sql))) return { technicians: technicians };
    return { technicians: await attachViewCostMarginFlags(sql, auth.tenantId, technicians) };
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
      const input = (body && typeof body === "object" ? body : {}) as ServiceTechnicianInput;
      const blocked = await techniciansWriteError(auth, sql, null, input.userId);
      if (blocked) return NextResponse.json({ error: blocked }, { status: 403 });
      const technician = await createServiceTechnician(sql, auth.tenantId, input);
      if (
        technician.userId &&
        Object.prototype.hasOwnProperty.call(input, "viewCostMargin") &&
        input.viewCostMargin != null
      ) {
        await setViewCostMarginOverride(sql, auth.tenantId, technician.userId, !!input.viewCostMargin);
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
        action: AUDIT_ACTIONS.SERVICE_TECHNICIAN_CREATE,
        entityType: "service_technician",
        entityId: technician.id,
        summary: "Created technician " + technician.name,
        after: flagged,
      });
      return { technician: flagged };
    },
    { manage: "technicians" }
  );
}
