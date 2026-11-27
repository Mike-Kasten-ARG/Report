import { AUDIT_ACTIONS, writeAuditEvent } from "../../../../lib/audit";
import { withServiceRead, withServiceWrite, readJsonBody } from "../../../../lib/service/_b_api";
import { deleteLocation, getLocation, updateLocation } from "../../../../lib/service/customersStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request, context: { params: { id: string } }) {
  return withServiceRead(request, "service/locations/id", async function (auth) {
    const location = await getLocation(auth.tenantId, context.params.id);
    return { location: location };
  });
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
      accessNotes: body.accessNotes || body.access_notes,
      isPrimary: body.isPrimary || body.is_primary,
      externalRef: body.externalRef || body.external_ref,
    });
    return { location: location };
  });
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
  });
}
