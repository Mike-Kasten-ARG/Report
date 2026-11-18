/**
 * Tenant-scoped audit list. Always WHERE tenant_id = session.tenantId.
 * Client tenantId query params are ignored. Master-without-tenant is
 * rejected the same way as Briefing (requireApiSessionTab → select a tenant).
 */
import { NextResponse } from "next/server";
import { requireApiSessionTab } from "../../../lib/auth/sessionTenant";
import { listUsernamesInTenant } from "../../../lib/auth/users";
import {
  auditFilterActions,
  isAuditSetupError,
  listAuditEvents,
  AUDIT_SETUP_PUBLIC,
} from "../../../lib/audit";
import { publicDbSetupMessage } from "../../../lib/http/curatedRouteError";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const scoped = await requireApiSessionTab("settings");
  if (!scoped.ok) return scoped.response;

  const tenantId = scoped.tenant.tenantId;
  const { searchParams } = new URL(request.url);
  try {
    const [listed, users] = await Promise.all([
      listAuditEvents({
        tenantId: tenantId,
        lockToTenant: true,
        actorUserId: searchParams.get("actorUserId"),
        action: searchParams.get("action"),
        from: searchParams.get("from"),
        to: searchParams.get("to"),
        limit: searchParams.get("limit") ? Number(searchParams.get("limit")) : 50,
        offset: searchParams.get("offset") ? Number(searchParams.get("offset")) : 0,
      }),
      listUsernamesInTenant(tenantId),
    ]);

    return NextResponse.json({
      events: listed.events,
      total: listed.total,
      limit: listed.limit,
      offset: listed.offset,
      actions: auditFilterActions(),
      users: users,
      tenantId: tenantId,
      tenantName: scoped.tenant.tenantName,
    });
  } catch (e: any) {
    if (isAuditSetupError(e)) {
      return NextResponse.json({
        events: [],
        total: 0,
        limit: 50,
        offset: 0,
        actions: auditFilterActions(),
        users: [],
        tenantId: tenantId,
        tenantName: scoped.tenant.tenantName,
        dbError: publicDbSetupMessage(e, "settings/audit", AUDIT_SETUP_PUBLIC),
      });
    }
    return internalErrorResponse(e, "settings/audit");
  }
}
