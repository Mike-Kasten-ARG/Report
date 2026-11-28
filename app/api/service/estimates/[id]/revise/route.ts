import { AUDIT_ACTIONS } from "../../../../../lib/audit/actions";
import { auditService, withServiceWrite } from "../../../_d";
import { serviceRoleCanManage } from "../../../../../lib/service/auth";
import { serviceClientError } from "../../../../../lib/service/db";
import { getEstimate, reviseEstimate } from "../../../../../lib/service/estimatesStore";
import { ownJobScope } from "../../../../../lib/service/techScope";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request, ctx: { params: { id: string } }) {
  return withServiceWrite(request, "service/estimates/revise", async function (auth) {
    const scope = await ownJobScope(auth);
    await getEstimate(auth.tenantId, ctx.params.id, scope.techId);
    if (!serviceRoleCanManage(auth.serviceRole)) {
      throw serviceClientError(403, "This action is for the office.");
    }
    const estimate = await reviseEstimate(auth.tenantId, ctx.params.id, scope.techId);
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
