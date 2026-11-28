import { withServiceRead, withServiceWrite, readJsonBody, SERVICE_B_MANAGE } from "../../../../lib/service/b/api";
import { createModel, getPricingSettings, listModels } from "../../../../lib/service/pricebookStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** D3: technicians may GET the pricebook (read-only). Writes stay SERVICE_B_MANAGE. */
export async function GET(request: Request) {
  return withServiceRead(request, "service/pricebook/models", async function (auth) {
    const { searchParams } = new URL(request.url);
    const models = await listModels(auth.tenantId, searchParams.get("q") || "");
    const settings = await getPricingSettings(auth.tenantId);
    return { models: models, settings: settings };
  });
}

export async function POST(request: Request) {
  return withServiceWrite(request, "service/pricebook/models", async function (auth) {
    const body = await readJsonBody(request);
    const model = await createModel(auth.tenantId, body);
    return { model: model };
  }, SERVICE_B_MANAGE);
}
