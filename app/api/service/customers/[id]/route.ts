import { AUDIT_ACTIONS, writeAuditEvent } from "../../../../lib/audit";
import { bodyField, withServiceRead, withServiceWrite, readJsonBody, SERVICE_B_MANAGE } from "../../../../lib/service/b/api";
import { deleteCustomer, getCustomer, listEquipment, updateCustomer } from "../../../../lib/service/customersStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request, context: { params: { id: string } }) {
  return withServiceRead(request, "service/customers/id", async function (auth) {
    const customer = await getCustomer(auth.tenantId, context.params.id);
    const equipment = await listEquipment(auth.tenantId, { customerId: customer.id, withHistory: true });
    return { customer: customer, equipment: equipment };
  }, SERVICE_B_MANAGE);
}

export async function PATCH(request: Request, context: { params: { id: string } }) {
  return withServiceWrite(request, "service/customers/id", async function (auth) {
    const body = await readJsonBody(request);
    const customer = await updateCustomer(auth.tenantId, context.params.id, {
      name: body.name,
      customerType: bodyField(body, "customerType", "customer_type", "type"),
      phone: body.phone,
      email: body.email,
      billingAddress: bodyField(body, "billingAddress", "billing_address"),
      billingCity: bodyField(body, "billingCity", "billing_city"),
      billingState: bodyField(body, "billingState", "billing_state"),
      billingZip: bodyField(body, "billingZip", "billing_zip"),
      customerSince: bodyField(body, "customerSince", "customer_since"),
      notes: body.notes,
      doNotService: bodyField(body, "doNotService", "do_not_service"),
      externalRef: bodyField(body, "externalRef", "external_ref"),
    });
    return { customer: customer };
  }, SERVICE_B_MANAGE);
}

export async function DELETE(request: Request, context: { params: { id: string } }) {
  return withServiceWrite(request, "service/customers/id", async function (auth) {
    const deleted = await deleteCustomer(auth.tenantId, context.params.id);
    await writeAuditEvent({
      request: request,
      tenantId: auth.tenantId,
      actorUserId: auth.userId,
      actorUsername: auth.username,
      action: AUDIT_ACTIONS.SERVICE_CUSTOMER_DELETE,
      entityType: "service_customer",
      entityId: deleted.id,
      summary: "Deleted service customer " + deleted.id,
      before: deleted,
    });
    return { ok: true, id: deleted.id };
  }, SERVICE_B_MANAGE);
}
