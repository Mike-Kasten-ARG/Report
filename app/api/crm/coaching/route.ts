import { NextResponse } from "next/server";
import { loadCrmCoaching, requireCrmCoachingApi } from "../../../lib/crm/coachingLoad";
import { crmScopePayload } from "../../../lib/crm/accountsAuth";
import { demoJson } from "../../../lib/demo/session";
import { crmFollowUpHttpResponse } from "../../../lib/crm/httpError";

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
    return crmFollowUpHttpResponse(e, "crm/coaching", { fallback: "Failed to load coaching workspace", extra: { source: { tables: ["public.crm_opportunities", "public.crm_activities", "public.crm_user_salesman"] } } });
  }
}
