import { NextResponse } from "next/server";
import { requireCrmActivityApi } from "../../../lib/crm/activityAuth";
import { CRM_AUDIT_EVENT_OPTIONS, listCrmAuditEvents, toCrmAuditApiEvent } from "../../../lib/crm/audit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function setupStatus(msg: string) {
  if (/CRM_DATABASE_URL is not set|Hermes, not DATABASE_URL|crm_audit_events/i.test(msg)) return 503;
  return 500;
}

/** Master-only tenant-scoped CRM create log. Newest first. */
export async function GET(request: Request) {
  try {
    const gated = await requireCrmActivityApi();
    if (!gated.ok) return gated.response;
    const { searchParams } = new URL(request.url);
    const listed = await listCrmAuditEvents({
      tenantId: gated.tenantId,
      eventType: searchParams.get("event_type") || searchParams.get("eventType"),
      limit: searchParams.get("limit"),
      offset: searchParams.get("offset"),
    });
    return NextResponse.json(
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
    const msg = e && e.message ? String(e.message) : "Failed to load CRM audit";
    return NextResponse.json(
      { error: msg, source: { env: "CRM_DATABASE_URL", table: "public.crm_audit_events" } },
      { status: setupStatus(msg) }
    );
  }
}
