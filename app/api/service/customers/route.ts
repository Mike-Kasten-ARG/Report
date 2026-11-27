import { withServiceRead, withServiceWrite, readJsonBody, SERVICE_B_MANAGE } from "../../../lib/service/b/api";
import { createCustomer, listCustomers } from "../../../lib/service/customersStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  return withServiceRead(request, "service/customers", async function (auth) {
    const { searchParams } = new URL(request.url);
    const customers = await listCustomers(auth.tenantId, {
      q: searchParams.get("q") || searchParams.get("search") || "",
      type: searchParams.get("type") || "all",
      limit: searchParams.get("limit") ? Number(searchParams.get("limit")) : 200,
    });
    return { customers: customers };
  }, SERVICE_B_MANAGE);
}

export async function POST(request: Request) {
  return withServiceWrite(request, "service/customers", async function (auth) {
    const body = await readJsonBody(request);
    const customer = await createCustomer(auth.tenantId, auth.username, {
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
  }, SERVICE_B_MANAGE);
}
