import { AUDIT_ACTIONS, writeAuditEvent } from "../../../../lib/audit";
import { withServiceRead, withServiceWrite, readJsonBody } from "../../../../lib/service/_b_api";
import { deleteCustomer, getCustomer, listEquipment, updateCustomer } from "../../../../lib/service/customersStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request, context: { params: { id: string } }) {
  return withServiceRead(request, "service/customers/id", async function (auth) {
    const customer = await getCustomer(auth.tenantId, context.params.id);
    const equipment = await listEquipment(auth.tenantId, { customerId: customer.id, withHistory: true });
    return { customer: customer, equipment: equipment };
  });
}

export async function PATCH(request: Request, context: { params: { id: string } }) {
  return withServiceWrite(request, "service/customers/id", async function (auth) {
    const body = await readJsonBody(request);
    const customer = await updateCustomer(auth.tenantId, context.params.id, {
      name: body.name,
      customerType: body.customerType || body.customer_type || body.type,
      phone: body.phone,
      email: body.email,
      billingAddress: body.billingAddress || body.billing_address,
      billingCity: body.billingCity || body.billing_city,
      billingState: body.billingState || body.billing_state,
      billingZip: body.billingZip || body.billing_zip,
      customerSince: body.customerSince || body.customer_since,
      notes: body.notes,
      doNotService: body.doNotService || body.do_not_service,
      externalRef: body.externalRef || body.external_ref,
    });
    return { customer: customer };
  });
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
      summary: "Deleted service customer " + deleted.name,
      before: deleted,
    });
    return { ok: true, id: deleted.id };
  });
}
