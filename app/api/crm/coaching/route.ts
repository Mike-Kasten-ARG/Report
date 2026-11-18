import { NextResponse } from "next/server";
import { loadCrmCoaching, requireCrmCoachingApi } from "../../../lib/crm/coachingLoad";
import { crmFollowUpHttpStatus } from "../../../lib/crm/activitiesMvpModel";
import { crmErrorText } from "../../../lib/crm/schemaErrors";
import { crmScopePayload } from "../../../lib/crm/accountsAuth";
import { demoJson } from "../../../lib/demo/session";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Manager coaching workspace — manager/master only. Book-scoped reads. */
export async function GET(request: Request) {
  try {
    const gated = await requireCrmCoachingApi(request);
    if (!gated.ok) return gated.response;
    const url = new URL(request.url);
    const data = await loadCrmCoaching({
      tenantId: gated.tenantId,
      scope: gated.scope,
      staleDays: url.searchParams.get("staleDays"),
    });
    return demoJson(
      {
        ...data,
        tenantId: gated.tenantId,
        scope: crmScopePayload(gated.scope),
        source: {
          env: ["CRM_DATABASE_URL", "DATABASE_URL"],
          tables: ["public.crm_opportunities", "public.crm_activities", "public.crm_user_salesman"],
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (e: unknown) {
    const msg = crmErrorText(e, "Failed to load coaching workspace");
    {
      const __status = crmFollowUpHttpStatus(msg);
      if (__status === 503 || __status < 500) {
        return NextResponse.json({
        error: msg,
        source: { tables: ["public.crm_opportunities", "public.crm_activities", "public.crm_user_salesman"] },
      }, { status: __status });
      }
      return internalErrorResponse(e, "crm/coaching");
    }
  }
}
