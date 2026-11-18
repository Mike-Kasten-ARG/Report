import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, writeAuditEvent } from "../../../lib/audit";
import { planUserMappings } from "../../../lib/auth/crmSalesmanAdmin";
import {
  deleteCrmSalesmanMapping,
  loadCrmSalesmanAdmin,
  replaceUserCrmSalesman,
  seedEmptyTenantCrmSalesman,
} from "../../../lib/auth/crmSalesmanAdminStore";
import { requireMasterAdmin } from "../../../lib/auth/sessionTenant";
import { textKey } from "../../../lib/auth/crmRoles";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function stringList(value: unknown) {
  if (!Array.isArray(value)) {
    const one = textKey(value);
    return one ? [one] : [];
  }
  const out: string[] = [];
  for (let i = 0; i < value.length; i++) {
    const item = textKey(value[i]);
    if (item) out.push(item);
  }
  return out;
}

function tenantIdFrom(request: Request, body?: Record<string, unknown>) {
  const url = new URL(request.url);
  return textKey((body && body.tenantId) || url.searchParams.get("tenantId"));
}

async function payloadResponse(tenantId: string | null) {
  const data = await loadCrmSalesmanAdmin(tenantId);
  return NextResponse.json(data);
}

export async function GET(request: Request) {
  const scoped = await requireMasterAdmin();
  if (!scoped.ok) return scoped.response;
  try {
    const wanted = tenantIdFrom(request) || (scoped.tenant ? scoped.tenant.tenantId : "");
    return await payloadResponse(wanted || null);
  } catch (e: any) {
    return internalErrorResponse(e, "master-settings/crm-salesman");
  }
}

export async function POST(request: Request) {
  const scoped = await requireMasterAdmin();
  if (!scoped.ok) return scoped.response;
  try {
    const body = (await request.json().catch(function () {
      return {};
    })) as Record<string, unknown>;
    const tenantId = tenantIdFrom(request, body);
    if (!tenantId) return NextResponse.json({ error: "tenantId is required" }, { status: 400 });
    if (body.seed === true || body.action === "seed") {
      const current = await loadCrmSalesmanAdmin(tenantId);
      const result = await seedEmptyTenantCrmSalesman({
        tenantId: tenantId,
        users: current.users,
      });
      await writeAuditEvent({
        request: request,
        tenantId: tenantId,
        actorUserId: scoped.userId,
        actorUsername: scoped.username,
        action: AUDIT_ACTIONS.CRM_USER_SALESMAN_CHANGE,
        entityType: "crm_user_salesman",
        entityId: tenantId,
        summary: result.seeded
          ? "Seeded crm_user_salesman master wildcards for " + result.inserted + " user(s)"
          : "CRM salesman seed skipped — mappings already exist or no master users",
        after: { seed: result },
      });
      const data = await loadCrmSalesmanAdmin(tenantId);
      return NextResponse.json({ ok: true, seed: result, ...data });
    }
    const userId = textKey(body.userId);
    if (!userId) return NextResponse.json({ error: "userId is required" }, { status: 400 });
    const current = await loadCrmSalesmanAdmin(tenantId);
    const available: string[] = [];
    for (let i = 0; i < current.availableSlsman.length; i++) {
      available.push(current.availableSlsman[i].slsman);
    }
    const planned = planUserMappings({
      role: body.role,
      slsmanCodes: stringList(body.slsmanCodes != null ? body.slsmanCodes : body.slsman),
      availableSlsman: available,
    });
    if (!planned.ok) return NextResponse.json({ error: planned.error }, { status: 400 });
    const before = current.users.filter(function (u) {
      return u.id === userId;
    })[0];
    await replaceUserCrmSalesman({ userId: userId, tenantId: tenantId, rows: planned.rows });
    await writeAuditEvent({
      request: request,
      tenantId: tenantId,
      actorUserId: scoped.userId,
      actorUsername: scoped.username,
      action: AUDIT_ACTIONS.CRM_USER_SALESMAN_CHANGE,
      entityType: "crm_user_salesman",
      entityId: userId,
      summary: "Updated CRM salesman mappings for " + (before ? before.username : userId),
      before: before ? before.mappings : [],
      after: planned.rows,
    });
    return NextResponse.json({ ok: true, ...(await loadCrmSalesmanAdmin(tenantId)) });
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to save CRM salesman mapping" }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  return POST(request);
}

export async function DELETE(request: Request) {
  const scoped = await requireMasterAdmin();
  if (!scoped.ok) return scoped.response;
  try {
    const body = (await request.json().catch(function () {
      return {};
    })) as Record<string, unknown>;
    const tenantId = tenantIdFrom(request, body);
    const userId = textKey(body.userId);
    const slsman = textKey(body.slsman);
    if (!tenantId || !userId || !slsman) {
      return NextResponse.json({ error: "tenantId, userId, and slsman are required" }, { status: 400 });
    }
    const current = await loadCrmSalesmanAdmin(tenantId);
    const before = current.users.filter(function (u) {
      return u.id === userId;
    })[0];
    const removed = await deleteCrmSalesmanMapping({ userId: userId, tenantId: tenantId, slsman: slsman });
    await writeAuditEvent({
      request: request,
      tenantId: tenantId,
      actorUserId: scoped.userId,
      actorUsername: scoped.username,
      action: AUDIT_ACTIONS.CRM_USER_SALESMAN_CHANGE,
      entityType: "crm_user_salesman",
      entityId: userId,
      summary:
        "Removed CRM salesman " +
        slsman +
        " from " +
        (before ? before.username : userId) +
        (removed ? "" : " (not found)"),
      before: before ? before.mappings : [],
    });
    return NextResponse.json({ ok: true, removed: removed, ...(await loadCrmSalesmanAdmin(tenantId)) });
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to remove CRM salesman mapping" }, { status: 400 });
  }
}
