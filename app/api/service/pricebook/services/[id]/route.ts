import { AUDIT_ACTIONS, writeAuditEvent } from "../../../../../lib/audit";
import { withServiceRead, withServiceWrite, readJsonBody, SERVICE_B_MANAGE } from "../../../../../lib/service/b/api";
import { deleteServiceItem, getServiceItem, updateServiceItem } from "../../../../../lib/service/pricebookStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** D3: technicians may GET the pricebook (read-only). Writes stay SERVICE_B_MANAGE. */
export async function GET(request: Request, context: { params: { id: string } }) {
  return withServiceRead(request, "service/pricebook/services/id", async function (auth) {
    const service = await getServiceItem(auth.tenantId, context.params.id);
    return { service: service };
  });
}

export async function PATCH(request: Request, context: { params: { id: string } }) {
  return withServiceWrite(request, "service/pricebook/services/id", async function (auth) {
    const body = await readJsonBody(request);
    const service = await updateServiceItem(auth.tenantId, context.params.id, body);
    return { service: service };
  }, SERVICE_B_MANAGE);
}

export async function DELETE(request: Request, context: { params: { id: string } }) {
  return withServiceWrite(request, "service/pricebook/services/id", async function (auth) {
    const deleted = await deleteServiceItem(auth.tenantId, context.params.id);
    await writeAuditEvent({
      request: request,
      tenantId: auth.tenantId,
      actorUserId: auth.userId,
      actorUsername: auth.username,
      action: AUDIT_ACTIONS.SERVICE_SERVICE_DELETE,
      entityType: "service_service",
      entityId: deleted.id,
      summary: "Deleted pricebook service",
      before: deleted,
    });
    return { ok: true, id: deleted.id };
  }, SERVICE_B_MANAGE);
}
