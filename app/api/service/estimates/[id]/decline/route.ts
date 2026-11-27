import { auditService, withServiceWrite } from "../../../_d";
import { AUDIT_ACTIONS } from "../../../../../lib/service/_d_contract_shims";
import { declineEstimate } from "../../../../../lib/service/estimatesStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request, ctx: { params: { id: string } }) {
  return withServiceWrite(request, "service/estimates/decline", async function (auth) {
    const estimate = await declineEstimate(auth.tenantId, ctx.params.id);
    await auditService(
      request,
      auth.tenantId,
      auth.username,
      AUDIT_ACTIONS.SERVICE_ESTIMATE_DECLINE,
      "service_estimate",
      estimate.id,
      "Declined EST-" + estimate.number
    );
    return { estimate: estimate };
  });
}
