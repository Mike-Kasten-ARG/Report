import { withServiceRead, withServiceWrite, readJsonBody, SERVICE_B_MANAGE } from "../../../lib/service/b/api";
import { createEquipment, listEquipment } from "../../../lib/service/customersStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  return withServiceRead(request, "service/equipment", async function (auth) {
    const { searchParams } = new URL(request.url);
    const equipment = await listEquipment(auth.tenantId, {
      locationId: searchParams.get("locationId") || searchParams.get("location"),
      customerId: searchParams.get("customerId") || searchParams.get("customer"),
      withHistory: true,
    });
    return { equipment: equipment };
  }, SERVICE_B_MANAGE);
}

export async function POST(request: Request) {
  return withServiceWrite(request, "service/equipment", async function (auth) {
    const body = await readJsonBody(request);
    const equipment = await createEquipment(auth.tenantId, {
      locationId: body.locationId || body.location_id,
      modelId: body.modelId || body.model_id,
      description: body.description,
      installYear: body.installYear || body.install_year,
      serial: body.serial,
      whereInstalled: body.whereInstalled || body.where_installed,
      warrantyExpires: body.warrantyExpires || body.warranty_expires,
      notes: body.notes,
      externalRef: body.externalRef || body.external_ref,
    });
    return { equipment: equipment };
  }, SERVICE_B_MANAGE);
}
