import { auditService, readJson, withServiceWrite } from "../../../_d";
import { AUDIT_ACTIONS } from "../../../../../lib/audit/actions";
import { servicePresentPayload } from "../../../../../lib/service/costMarginAccess";
import { signEstimate } from "../../../../../lib/service/estimatesStore";
import { ownJobScope } from "../../../../../lib/service/techScope";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request, ctx: { params: { id: string } }) {
  return withServiceWrite(request, "service/estimates/sign", async function (auth) {
    const scope = await ownJobScope(auth);
    const body = await readJson(request);
    const estimate = await signEstimate(auth.tenantId, ctx.params.id, {
      optionId: String(body.optionId || body.soldOptionId || ""),
      signedBy: String(body.signedBy || body.signature || ""),
      agreed: body.agreed === true || body.agreed === "true" || body.agreed === 1,
      ip: auth.ip,
      expectedTotal: body.expectedTotal as number | string | null,
      snappedAt: body.snappedAt ? String(body.snappedAt) : null,
    }, scope.techId);
    await auditService(
      request,
      auth.tenantId,
      auth.username,
      AUDIT_ACTIONS.SERVICE_ESTIMATE_SIGN,
      "service_estimate",
      estimate.id,
      "Signed EST-" + estimate.number + " by " + estimate.signedBy,
      { signedBy: estimate.signedBy, signedAt: estimate.signedAt, signatureIp: estimate.signatureIp }
    );
    return servicePresentPayload({ estimate: estimate });
  });
}
