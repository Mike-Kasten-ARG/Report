import { AUDIT_ACTIONS, writeAuditEvent } from "../../../../../lib/audit";
import { withServiceRead, withServiceWrite, readJsonBody, SERVICE_B_MANAGE } from "../../../../../lib/service/b/api";
import { deleteModel, getModel, updateModel } from "../../../../../lib/service/pricebookStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** D3: technicians may GET the pricebook (read-only). Writes stay SERVICE_B_MANAGE. */
export async function GET(request: Request, context: { params: { id: string } }) {
  return withServiceRead(request, "service/pricebook/models/id", async function (auth) {
    const model = await getModel(auth.tenantId, context.params.id);
    return { model: model };
  });
}

export async function PATCH(request: Request, context: { params: { id: string } }) {
  return withServiceWrite(request, "service/pricebook/models/id", async function (auth) {
    const body = await readJsonBody(request);
    const model = await updateModel(auth.tenantId, context.params.id, body);
    return { model: model };
  }, SERVICE_B_MANAGE);
}

export async function DELETE(request: Request, context: { params: { id: string } }) {
  return withServiceWrite(request, "service/pricebook/models/id", async function (auth) {
    const deleted = await deleteModel(auth.tenantId, context.params.id);
    await writeAuditEvent({
      request: request,
      tenantId: auth.tenantId,
      actorUserId: auth.userId,
      actorUsername: auth.username,
      action: AUDIT_ACTIONS.SERVICE_MODEL_DELETE,
      entityType: "service_equipment_model",
      entityId: deleted.id,
      summary: "Deleted equipment model",
      before: deleted,
    });
    return { ok: true, id: deleted.id };
  }, SERVICE_B_MANAGE);
}
