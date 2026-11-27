import { AUDIT_ACTIONS, writeAuditEvent } from "../../../../lib/audit";
import { bodyField, withServiceRead, withServiceWrite, readJsonBody, SERVICE_B_MANAGE } from "../../../../lib/service/b/api";
import { deleteEquipment, getEquipment, updateEquipment } from "../../../../lib/service/customersStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request, context: { params: { id: string } }) {
  return withServiceRead(request, "service/equipment/id", async function (auth) {
    const equipment = await getEquipment(auth.tenantId, context.params.id);
    return { equipment: equipment };
  }, SERVICE_B_MANAGE);
}

export async function PATCH(request: Request, context: { params: { id: string } }) {
  return withServiceWrite(request, "service/equipment/id", async function (auth) {
    const body = await readJsonBody(request);
    const equipment = await updateEquipment(auth.tenantId, context.params.id, {
      locationId: bodyField(body, "locationId", "location_id"),
      modelId: bodyField(body, "modelId", "model_id"),
      description: body.description,
      installYear: bodyField(body, "installYear", "install_year"),
      serial: body.serial,
      whereInstalled: bodyField(body, "whereInstalled", "where_installed"),
      warrantyExpires: bodyField(body, "warrantyExpires", "warranty_expires"),
      notes: body.notes,
      externalRef: bodyField(body, "externalRef", "external_ref"),
    });
    return { equipment: equipment };
  }, SERVICE_B_MANAGE);
}

export async function DELETE(request: Request, context: { params: { id: string } }) {
  return withServiceWrite(request, "service/equipment/id", async function (auth) {
    const deleted = await deleteEquipment(auth.tenantId, context.params.id);
    await writeAuditEvent({
      request: request,
      tenantId: auth.tenantId,
      actorUserId: auth.userId,
      actorUsername: auth.username,
      action: AUDIT_ACTIONS.SERVICE_EQUIPMENT_DELETE,
      entityType: "service_installed_equipment",
      entityId: deleted.id,
      summary: "Deleted installed equipment",
      before: deleted,
    });
    return { ok: true, id: deleted.id };
  }, SERVICE_B_MANAGE);
}
