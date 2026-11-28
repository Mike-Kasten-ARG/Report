import { withServiceWrite, readJson } from "../../../../_d";
import { deleteOption, updateOption } from "../../../../../../lib/service/estimatesStore";
import { ownJobScope } from "../../../../../../lib/service/techScope";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function PATCH(request: Request, ctx: { params: { id: string; optionId: string } }) {
  return withServiceWrite(request, "service/estimates/option", async function (auth) {
    const scope = await ownJobScope(auth);
    const body = await readJson(request);
    const estimate = await updateOption(
      auth.tenantId,
      ctx.params.id,
      ctx.params.optionId,
      {
        name: body.name == null ? undefined : String(body.name),
        discountPct: body.discountPct == null ? undefined : Number(body.discountPct),
      },
      scope.techId
    );
    return { estimate: estimate };
  });
}

export async function DELETE(request: Request, ctx: { params: { id: string; optionId: string } }) {
  return withServiceWrite(request, "service/estimates/option", async function (auth) {
    const scope = await ownJobScope(auth);
    const estimate = await deleteOption(auth.tenantId, ctx.params.id, ctx.params.optionId, scope.techId);
    return { estimate: estimate };
  });
}
