import { withServiceRead, withServiceWrite, readJsonBody, SERVICE_B_MANAGE } from "../../../../lib/service/b/api";
import { createServiceItem, listServices } from "../../../../lib/service/pricebookStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** D3: technicians may GET the pricebook (read-only). Writes stay SERVICE_B_MANAGE. */
export async function GET(request: Request) {
  return withServiceRead(request, "service/pricebook/services", async function (auth) {
    const { searchParams } = new URL(request.url);
    const services = await listServices(auth.tenantId, searchParams.get("q") || "");
    return { services: services };
  });
}

export async function POST(request: Request) {
  return withServiceWrite(request, "service/pricebook/services", async function (auth) {
    const body = await readJsonBody(request);
    const service = await createServiceItem(auth.tenantId, body);
    return { service: service };
  }, SERVICE_B_MANAGE);
}
