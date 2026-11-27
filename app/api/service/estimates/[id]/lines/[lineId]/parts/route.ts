import { withServiceWrite, readJson } from "../../../../../_d";
import { setLineParts } from "../../../../../../../lib/service/estimatesStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function PUT(request: Request, ctx: { params: { id: string; lineId: string } }) {
  return withServiceWrite(request, "service/estimates/line-parts", async function (auth) {
    const body = await readJson(request);
    const parts = body.parts && typeof body.parts === "object" ? (body.parts as Record<string, number>) : {};
    const estimate = await setLineParts(auth.tenantId, ctx.params.id, ctx.params.lineId, parts);
    return { estimate: estimate };
  });
}
