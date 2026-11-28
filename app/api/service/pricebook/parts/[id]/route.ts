import { AUDIT_ACTIONS, writeAuditEvent } from "../../../../../lib/audit";
import { withServiceRead, withServiceWrite, readJsonBody, SERVICE_B_MANAGE } from "../../../../../lib/service/b/api";
import { deletePart, getPart, updatePart } from "../../../../../lib/service/pricebookStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** D3: technicians may GET the pricebook (read-only). Writes stay SERVICE_B_MANAGE. */
export async function GET(request: Request, context: { params: { id: string } }) {
  return withServiceRead(request, "service/pricebook/parts/id", async function (auth) {
    const part = await getPart(auth.tenantId, context.params.id);
    return { part: part };
  });
}

export async function PATCH(request: Request, context: { params: { id: string } }) {
  return withServiceWrite(request, "service/pricebook/parts/id", async function (auth) {
    const body = await readJsonBody(request);
    const part = await updatePart(auth.tenantId, context.params.id, body);
    return { part: part };
  }, SERVICE_B_MANAGE);
}

export async function DELETE(request: Request, context: { params: { id: string } }) {
  return withServiceWrite(request, "service/pricebook/parts/id", async function (auth) {
    const deleted = await deletePart(auth.tenantId, context.params.id);
    await writeAuditEvent({
      request: request,
      tenantId: auth.tenantId,
      actorUserId: auth.userId,
      actorUsername: auth.username,
      action: AUDIT_ACTIONS.SERVICE_PART_DELETE,
      entityType: "service_part",
      entityId: deleted.id,
      summary: "Deleted pricebook part",
      before: deleted,
    });
    return { ok: true, id: deleted.id };
  }, SERVICE_B_MANAGE);
}
