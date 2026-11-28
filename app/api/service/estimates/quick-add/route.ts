import { withServiceWrite, readJson } from "../../_d";
import { loadCatalog, loadSettings, quickAddEstimate } from "../../../../lib/service/estimatesStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  return withServiceWrite(request, "service/estimates/quick-add", async function (ctx) {
    const body = await readJson(request);
    const estimate = await quickAddEstimate(ctx.tenantId, {
      jobId: String(body.jobId || ""),
      installedEquipmentId: String(body.installedEquipmentId || ""),
      mode: String(body.mode || ""),
      createdBy: ctx.username,
    });
    const catalog = await loadCatalog(ctx.tenantId);
    const settings = await loadSettings(ctx.tenantId);
    return { estimate: estimate, catalog: catalog, settings: settings };
  });
}
