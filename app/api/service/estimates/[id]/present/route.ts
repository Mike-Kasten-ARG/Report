import { auditService, withServiceWrite } from "../../../_d";
import { AUDIT_ACTIONS } from "../../../../../lib/audit/actions";
import { servicePresentPayload } from "../../../../../lib/service/costMarginAccess";
import { presentEstimate } from "../../../../../lib/service/estimatesStore";
import { ownJobScope } from "../../../../../lib/service/techScope";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request, ctx: { params: { id: string } }) {
  return withServiceWrite(request, "service/estimates/present", async function (auth) {
    const scope = await ownJobScope(auth);
    const estimate = await presentEstimate(auth.tenantId, ctx.params.id, scope.techId);
    await auditService(
      request,
      auth.tenantId,
      auth.username,
      AUDIT_ACTIONS.SERVICE_ESTIMATE_PRESENT,
      "service_estimate",
      estimate.id,
      "Presented EST-" + estimate.number,
      { status: estimate.status, presentedAt: estimate.presentedAt }
    );
    return servicePresentPayload({ estimate: estimate });
  });
}
