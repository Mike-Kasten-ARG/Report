import { auditService, withServiceWrite } from "../../../_d";
import { reviseEstimate } from "../../../../../lib/service/estimatesStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request, ctx: { params: { id: string } }) {
  return withServiceWrite(request, "service/estimates/revise", async function (auth) {
    const estimate = await reviseEstimate(auth.tenantId, ctx.params.id);
    await auditService(
      request,
      auth.tenantId,
      auth.username,
      "service.estimate.revise",
      "service_estimate",
      estimate.id,
      "Revised EST-" + estimate.number + " back to draft",
      { status: estimate.status }
    );
    return { estimate: estimate };
  });
}
