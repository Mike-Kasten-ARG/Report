import { withServiceRead, withServiceWrite, readJsonBody, SERVICE_B_MANAGE } from "../../../lib/service/b/api";
import { createLocation, listLocations } from "../../../lib/service/customersStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  return withServiceRead(request, "service/locations", async function (auth) {
    const { searchParams } = new URL(request.url);
    const customerId = searchParams.get("customerId") || searchParams.get("customer") || "";
    const locations = await listLocations(auth.tenantId, customerId);
    return { locations: locations };
  }, SERVICE_B_MANAGE);
}

export async function POST(request: Request) {
  return withServiceWrite(request, "service/locations", async function (auth) {
    const body = await readJsonBody(request);
    const location = await createLocation(auth.tenantId, {
      customerId: body.customerId || body.customer_id,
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
  }, SERVICE_B_MANAGE);
}
