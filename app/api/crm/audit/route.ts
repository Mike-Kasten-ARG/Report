import { NextResponse } from "next/server";
import { requireCrmActivityApi } from "../../../lib/crm/activityAuth";
import { CRM_AUDIT_EVENT_OPTIONS, listCrmAuditEvents, toCrmAuditApiEvent } from "../../../lib/crm/audit";
import { crmErrorText, crmRouteStatus } from "../../../lib/crm/schemaErrors";
import { demoJson } from "../../../lib/demo/session";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function setupStatus(msg: string) {
  return crmRouteStatus(msg);
}

/** Master-only tenant-scoped CRM create log. Newest first. */
export async function GET(request: Request) {
  try {
    const gated = await requireCrmActivityApi(request);
    if (!gated.ok) return gated.response;
    const { searchParams } = new URL(request.url);
    const listed = await listCrmAuditEvents({
      tenantId: gated.tenantId,
      eventType: searchParams.get("event_type") || searchParams.get("eventType"),
      limit: searchParams.get("limit"),
      offset: searchParams.get("offset"),
    });
    return demoJson(
      {
        events: listed.events.map(function (event) {
          return { ...toCrmAuditApiEvent(event), derived: event.derived };
        }),
        total: listed.total,
        limit: listed.limit,
        offset: listed.offset,
        derived: listed.derived,
        eventTypes: CRM_AUDIT_EVENT_OPTIONS,
        tenantId: gated.tenantId,
        source: listed.source,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (e: any) {
    const msg = crmErrorText(e, "Failed to load CRM audit");
    {
      const __status = setupStatus(msg);
      if (__status === 503 || __status < 500) {
        return NextResponse.json({ error: msg, source: { env: "CRM_DATABASE_URL", table: "public.crm_audit_events" } }, { status: __status });
      }
      return internalErrorResponse(e, "crm/audit");
    }
  }
}
