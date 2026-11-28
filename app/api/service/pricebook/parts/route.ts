import { withServiceRead, withServiceWrite, readJsonBody, SERVICE_B_MANAGE } from "../../../../lib/service/b/api";
import { createPart, getPricingSettings, listParts } from "../../../../lib/service/pricebookStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** D3: technicians may GET the pricebook (read-only). Writes stay SERVICE_B_MANAGE. */
export async function GET(request: Request) {
  return withServiceRead(request, "service/pricebook/parts", async function (auth) {
    const { searchParams } = new URL(request.url);
    const parts = await listParts(auth.tenantId, searchParams.get("q") || "");
    const settings = await getPricingSettings(auth.tenantId);
    return { parts: parts, settings: settings };
  });
}

export async function POST(request: Request) {
  return withServiceWrite(request, "service/pricebook/parts", async function (auth) {
    const body = await readJsonBody(request);
    const part = await createPart(auth.tenantId, body);
    return { part: part };
  }, SERVICE_B_MANAGE);
}
