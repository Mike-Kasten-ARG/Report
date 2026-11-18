/**
 * Master-only audit list (all tenants, optional tenant filter).
 * Tenant users use GET /api/settings/audit, which locks to session.tenantId.
 */
import { NextResponse } from "next/server";
import { requireMasterSession } from "../../../lib/auth/sessionTenant";
import { listActiveTenants, listUsersWithMemberships } from "../../../lib/auth/users";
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
  const gated = await requireMasterSession();
  if (!gated.ok) return gated.response;

  const { searchParams } = new URL(request.url);
  try {
    const [listed, tenants, users] = await Promise.all([
      listAuditEvents({
        tenantId: searchParams.get("tenantId"),
        actorUserId: searchParams.get("actorUserId"),
        action: searchParams.get("action"),
        from: searchParams.get("from"),
        to: searchParams.get("to"),
        limit: searchParams.get("limit") ? Number(searchParams.get("limit")) : 50,
        offset: searchParams.get("offset") ? Number(searchParams.get("offset")) : 0,
      }),
      listActiveTenants(),
      listUsersWithMemberships(),
    ]);

    const userOpts: { id: string; username: string }[] = [];
    for (let i = 0; i < users.length; i++) {
      userOpts.push({ id: users[i].id, username: users[i].username });
    }

    return NextResponse.json({
      events: listed.events,
      total: listed.total,
      limit: listed.limit,
      offset: listed.offset,
      actions: auditFilterActions(),
      tenants: tenants.map(function (t) {
        return { id: t.id, name: t.name, companyTag: t.company_tag };
      }),
      users: userOpts,
    });
  } catch (e: any) {
    if (isAuditSetupError(e)) {
      return NextResponse.json({
        events: [],
        total: 0,
        limit: 50,
        offset: 0,
        actions: auditFilterActions(),
        tenants: [],
        users: [],
        dbError: publicDbSetupMessage(e, "master-settings/audit", AUDIT_SETUP_PUBLIC),
      });
    }
    return internalErrorResponse(e, "master-settings/audit");
  }
}
