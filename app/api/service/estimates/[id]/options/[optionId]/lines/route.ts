import { withServiceWrite, readJson } from "../../../../../_d";
import { addLine } from "../../../../../../../lib/service/estimatesStore";
import { ownJobScope } from "../../../../../../../lib/service/techScope";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request, ctx: { params: { id: string; optionId: string } }) {
  return withServiceWrite(request, "service/estimates/lines", async function (auth) {
    const scope = await ownJobScope(auth);
    const body = await readJson(request);
    const estimate = await addLine(auth.tenantId, ctx.params.id, ctx.params.optionId, {
      kind: String(body.kind || ""),
      modelId: body.modelId == null ? null : String(body.modelId),
      installedEquipmentId: body.installedEquipmentId == null ? null : String(body.installedEquipmentId),
      mode: body.mode == null ? null : String(body.mode),
      partId: body.partId == null ? null : String(body.partId),
      serviceId: body.serviceId == null ? null : String(body.serviceId),
      qty: body.qty == null ? 1 : Number(body.qty),
      parts: body.parts && typeof body.parts === "object" ? (body.parts as Record<string, number>) : null,
    }, scope.techId);
    return { estimate: estimate };
  });
}
