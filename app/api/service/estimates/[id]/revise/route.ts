import { AUDIT_ACTIONS } from "../../../../../lib/audit/actions";
import { auditService, withServiceWrite } from "../../../_d";
import { serviceRoleCanManage } from "../../../../../lib/service/auth";
import { serviceClientError } from "../../../../../lib/service/db";
import { reviseEstimate } from "../../../../../lib/service/estimatesStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request, ctx: { params: { id: string } }) {
  return withServiceWrite(request, "service/estimates/revise", async function (auth) {
    if (!serviceRoleCanManage(auth.serviceRole)) {
      throw serviceClientError(403, "This action is for the office.");
    }
    const estimate = await reviseEstimate(auth.tenantId, ctx.params.id);
    await auditService(
      request,
      auth.tenantId,
      auth.username,
      AUDIT_ACTIONS.SERVICE_ESTIMATE_REVISE,
      "service_estimate",
      estimate.id,
      "Revised EST-" + estimate.number + " back to draft",
      { status: estimate.status }
    );
    return { estimate: estimate };
  });
}
