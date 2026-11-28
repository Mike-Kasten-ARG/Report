import { withServiceWrite, readJson } from "../../_d";
import { getEstimate, loadCatalog, loadSettings, renameEstimate } from "../../../../lib/service/estimatesStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request, ctx: { params: { id: string } }) {
  return withServiceWrite(request, "service/estimates/id", async function (auth) {
    const estimate = await getEstimate(auth.tenantId, ctx.params.id);
    const catalog = await loadCatalog(auth.tenantId);
    const settings = await loadSettings(auth.tenantId);
    return { estimate: estimate, catalog: catalog, settings: settings };
  });
}

export async function PATCH(request: Request, ctx: { params: { id: string } }) {
  return withServiceWrite(request, "service/estimates/id", async function (auth) {
    const body = await readJson(request);
    const estimate = await renameEstimate(auth.tenantId, ctx.params.id, String(body.name || ""));
    return { estimate: estimate };
  });
}
