import { NextResponse } from "next/server";
import {
  loadCrmInactivityExceptions,
  requireCrmManagerExceptionsApi,
} from "../../../../lib/crm/inactivityExceptions";
import { crmFollowUpHttpStatus } from "../../../../lib/crm/activitiesMvpModel";
import { crmErrorText } from "../../../../lib/crm/schemaErrors";
import { demoJson } from "../../../../lib/demo/session";
import { internalErrorResponse } from "../../../../lib/http/internalError";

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
    const msg = crmErrorText(e, "Failed to load inactivity exceptions");
    {
      const __status = crmFollowUpHttpStatus(msg);
      if (__status === 503 || __status < 500) {
        return NextResponse.json({ error: msg, source: { tables: ["public.crm_user_salesman", "public.crm_activities"] } }, { status: __status });
      }
      return internalErrorResponse(e, "crm/exceptions/inactivity");
    }
  }
}
