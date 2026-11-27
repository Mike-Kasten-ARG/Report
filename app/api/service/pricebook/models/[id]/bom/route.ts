import { withServiceWrite, readJsonBody, SERVICE_B_MANAGE } from "../../../../../../lib/service/b/api";
import { addBomLine, removeBomLine, swapBomPart, updateBomLine } from "../../../../../../lib/service/pricebookStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request, context: { params: { id: string } }) {
  return withServiceWrite(request, "service/pricebook/models/bom", async function (auth) {
    const body = await readJsonBody(request);
    const model = await addBomLine(
      auth.tenantId,
      context.params.id,
      String(body.partId || body.part_id || ""),
      Number(body.qty != null ? body.qty : 1)
    );
    return { model: model };
  }, SERVICE_B_MANAGE);
}

export async function PATCH(request: Request, context: { params: { id: string } }) {
  return withServiceWrite(request, "service/pricebook/models/bom", async function (auth) {
    const body = await readJsonBody(request);
    if (body.toPartId || body.to_part_id) {
      const model = await swapBomPart(
        auth.tenantId,
        context.params.id,
        String(body.fromPartId || body.from_part_id || body.partId || ""),
        String(body.toPartId || body.to_part_id || "")
      );
      return { model: model };
    }
    const model = await updateBomLine(
      auth.tenantId,
      context.params.id,
      String(body.partId || body.part_id || ""),
      Number(body.qty)
    );
    return { model: model };
  }, SERVICE_B_MANAGE);
}

export async function DELETE(request: Request, context: { params: { id: string } }) {
  return withServiceWrite(request, "service/pricebook/models/bom", async function (auth) {
    const { searchParams } = new URL(request.url);
    const partId = searchParams.get("partId") || searchParams.get("part") || "";
    const model = await removeBomLine(auth.tenantId, context.params.id, partId);
    return { model: model };
  }, SERVICE_B_MANAGE);
}
