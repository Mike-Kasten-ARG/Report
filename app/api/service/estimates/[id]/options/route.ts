import { withServiceWrite, readJson } from "../../../_d";
import { addOption } from "../../../../../lib/service/estimatesStore";
import { ownJobScope } from "../../../../../lib/service/techScope";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request, ctx: { params: { id: string } }) {
  return withServiceWrite(request, "service/estimates/options", async function (auth) {
    const scope = await ownJobScope(auth);
    const body = await readJson(request);
    const estimate = await addOption(
      auth.tenantId,
      ctx.params.id,
      {
        name: body.name == null ? undefined : String(body.name),
        duplicateFrom: body.duplicateFrom == null ? null : String(body.duplicateFrom),
      },
      scope.techId
    );
    return { estimate: estimate };
  });
}
