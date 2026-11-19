import { NextResponse } from "next/server";
import {
  loadCrmInactivityExceptions,
  requireCrmManagerExceptionsApi,
} from "../../../../lib/crm/inactivityExceptions";
import { demoJson } from "../../../../lib/demo/session";
import { crmFollowUpHttpResponse } from "../../../../lib/crm/httpError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** CRM #6 — manager/master only. Salespeople with zero crm_activities this tenant week. */
export async function GET(request: Request) {
  try {
    const gated = await requireCrmManagerExceptionsApi(request);
    if (!gated.ok) return gated.response;
    const data = await loadCrmInactivityExceptions({ tenantId: gated.tenantId });
    return demoJson(
      {
        ...data,
        tenantId: gated.tenantId,
        source: {
          env: ["DATABASE_URL", "CRM_DATABASE_URL"],
          tables: ["public.crm_user_salesman", "public.crm_activities"],
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (e: unknown) {
    return crmFollowUpHttpResponse(e, "crm/exceptions/inactivity", { fallback: "Failed to load inactivity exceptions", extra: { source: { tables: ["public.crm_user_salesman", "public.crm_activities"] } } });
  }
}
