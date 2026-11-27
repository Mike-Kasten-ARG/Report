import { AUDIT_ACTIONS, writeAuditEvent } from "../../../../lib/audit";
import { bodyField, withServiceRead, withServiceWrite, readJsonBody, SERVICE_B_MANAGE } from "../../../../lib/service/b/api";
import { deleteLocation, getLocation, updateLocation } from "../../../../lib/service/customersStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request, context: { params: { id: string } }) {
  return withServiceRead(request, "service/locations/id", async function (auth) {
    const location = await getLocation(auth.tenantId, context.params.id);
    return { location: location };
  }, SERVICE_B_MANAGE);
}

export async function PATCH(request: Request, context: { params: { id: string } }) {
  return withServiceWrite(request, "service/locations/id", async function (auth) {
    const body = await readJsonBody(request);
    const location = await updateLocation(auth.tenantId, context.params.id, {
      label: body.label,
      address: body.address,
      city: body.city,
      state: body.state,
      zip: body.zip,
      accessNotes: bodyField(body, "accessNotes", "access_notes"),
      isPrimary: bodyField(body, "isPrimary", "is_primary"),
      externalRef: bodyField(body, "externalRef", "external_ref"),
    });
    return { location: location };
  }, SERVICE_B_MANAGE);
}

export async function DELETE(request: Request, context: { params: { id: string } }) {
  return withServiceWrite(request, "service/locations/id", async function (auth) {
    const deleted = await deleteLocation(auth.tenantId, context.params.id);
    await writeAuditEvent({
      request: request,
      tenantId: auth.tenantId,
      actorUserId: auth.userId,
      actorUsername: auth.username,
      action: AUDIT_ACTIONS.SERVICE_LOCATION_DELETE,
      entityType: "service_location",
      entityId: deleted.id,
      summary: "Deleted service location",
      before: deleted,
    });
    return { ok: true, id: deleted.id };
  }, SERVICE_B_MANAGE);
}
