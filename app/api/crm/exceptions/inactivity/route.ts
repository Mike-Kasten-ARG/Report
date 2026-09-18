import { NextResponse } from "next/server";
import {
  loadCrmInactivityExceptions,
  requireCrmManagerExceptionsApi,
} from "../../../../lib/crm/inactivityExceptions";
import { crmFollowUpHttpStatus } from "../../../../lib/crm/activitiesMvpModel";
import { crmErrorText } from "../../../../lib/crm/schemaErrors";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** CRM #6 — manager/master only. Salespeople with zero crm_activities this tenant week. */
export async function GET() {
  try {
    const gated = await requireCrmManagerExceptionsApi();
    if (!gated.ok) return gated.response;
    const data = await loadCrmInactivityExceptions({ tenantId: gated.tenantId });
    return NextResponse.json(
      {
        ...data,
        tenantId: gated.tenantId,
        source: {
          env: ["DATABASE_URL", "CRM_DATABASE_URL"],
          tables: ["public.crm_user_salesman", "public.nte_so_h", "public.crm_activities"],
          join: "nte_so_h.slsman → cust_num → crm_activities.account_cust_num (Inform text)",
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (e: unknown) {
    const msg = crmErrorText(e, "Failed to load inactivity exceptions");
    return NextResponse.json(
      { error: msg, source: { tables: ["public.crm_user_salesman", "public.crm_activities"] } },
      { status: crmFollowUpHttpStatus(msg) }
    );
  }
}
