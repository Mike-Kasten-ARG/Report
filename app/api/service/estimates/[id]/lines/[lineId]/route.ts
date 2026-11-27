import { withServiceWrite, readJson } from "../../../../_d";
import { deleteLine, updateLine } from "../../../../../../lib/service/estimatesStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function PATCH(request: Request, ctx: { params: { id: string; lineId: string } }) {
  return withServiceWrite(request, "service/estimates/line", async function (auth) {
    const body = await readJson(request);
    const estimate = await updateLine(auth.tenantId, ctx.params.id, ctx.params.lineId, {
      mode: body.mode == null ? undefined : String(body.mode),
      qty: body.qty == null ? undefined : Number(body.qty),
      partId: body.partId == null ? undefined : String(body.partId),
      serviceId: body.serviceId == null ? undefined : String(body.serviceId),
      modelId: body.modelId == null ? undefined : String(body.modelId),
      parts: body.parts && typeof body.parts === "object" ? (body.parts as Record<string, number>) : undefined,
    });
    return { estimate: estimate };
  });
}

export async function DELETE(request: Request, ctx: { params: { id: string; lineId: string } }) {
  return withServiceWrite(request, "service/estimates/line", async function (auth) {
    const estimate = await deleteLine(auth.tenantId, ctx.params.id, ctx.params.lineId);
    return { estimate: estimate };
  });
}
