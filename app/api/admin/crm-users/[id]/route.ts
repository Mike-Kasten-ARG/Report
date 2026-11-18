import { NextResponse } from "next/server";
import { requireAskMikeAdminApi } from "../../../../lib/auth/askMikeAdminGate";
import { loadCrmUserMasterDetail, saveCrmUserMaster } from "../../../../lib/admin/crmUserMasterLoad";
import { AUDIT_ACTIONS, writeAuditEvent } from "../../../../lib/audit";
import { internalErrorResponse } from "../../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function userIdFrom(params: { id?: string }) {
  return String((params && params.id) || "").trim();
}

export async function GET(request: Request, context: { params: { id: string } }) {
  const scoped = await requireAskMikeAdminApi();
  if (!scoped.ok) return scoped.response;
  const userId = userIdFrom(context.params);
  if (!userId) return NextResponse.json({ error: "userId is required" }, { status: 400 });
  try {
    const url = new URL(request.url);
    const tenantId = String(url.searchParams.get("tenantId") || "").trim();
    if (!tenantId) return NextResponse.json({ error: "tenantId is required" }, { status: 400 });
    const detail = await loadCrmUserMasterDetail(userId, tenantId);
    return NextResponse.json(detail);
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to load CRM user";
    if (msg === "User not found" || msg === "Tenant not found" || msg === "User is not on this tenant") {
      return NextResponse.json({ error: msg }, { status: 404 });
    }
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function PATCH(request: Request, context: { params: { id: string } }) {
  const scoped = await requireAskMikeAdminApi();
  if (!scoped.ok) return scoped.response;
  const userId = userIdFrom(context.params);
  if (!userId) return NextResponse.json({ error: "userId is required" }, { status: 400 });
  try {
    const body = await request.json().catch(function () {
      return {};
    });
    const tenantId = String(body.tenantId || "").trim();
    if (!tenantId) return NextResponse.json({ error: "tenantId is required" }, { status: 400 });
    const result = await saveCrmUserMaster({
      userId: userId,
      tenantId: tenantId,
      enabled: typeof body.enabled === "boolean" ? body.enabled : undefined,
      role: body.role,
      slsmanCodes: body.slsmanCodes,
    });
    await writeAuditEvent({
      request: request,
      tenantId: tenantId,
      actorUserId: scoped.userId,
      actorUsername: scoped.username,
      action: AUDIT_ACTIONS.CRM_USER_ACCESS_CHANGE,
      entityType: "crm_user_access",
      entityId: userId,
      summary: "Updated CRM user access for " + (result.user && result.user.username ? result.user.username : userId),
      after: {
        tenantId: tenantId,
        enabled: result.user && result.user.enabled,
        role: result.user && result.user.role,
        slsmanCodes: result.user && result.user.slsmanCodes,
      },
    });
    return NextResponse.json(result);
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Failed to update CRM user";
    if (msg === "User is not on this tenant") {
      return NextResponse.json({ error: msg }, { status: 403 });
    }
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
