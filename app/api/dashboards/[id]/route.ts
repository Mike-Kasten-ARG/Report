import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../../lib/audit";
import { requireApiSessionTab } from "../../../lib/auth/sessionTenant";
import { markOpenedSafe } from "../../../lib/builderOpens";
import { MIKES_BUILDER_TAB_ID } from "../../../lib/nav/tabs";
import {
  deleteDashboard,
  getDashboard,
  normalizeLayout,
  normalizeScope,
  updateDashboard,
} from "../../../lib/dashboards";

export const dynamic = "force-dynamic";

async function notWritableResponse(tenantId: string, id: string, userId: string) {
  const viewable = await getDashboard(tenantId, id, userId);
  if (viewable) {
    return NextResponse.json({ error: "You cannot change this dashboard" }, { status: 403 });
  }
  return NextResponse.json({ error: "Dashboard not found" }, { status: 404 });
}

export async function GET(_request: Request, ctx: { params: { id: string } }) {
  try {
    const scoped = await requireApiSessionTab(MIKES_BUILDER_TAB_ID);
    if (!scoped.ok) return scoped.response;
    const dashboard = await getDashboard(scoped.tenant.tenantId, ctx.params.id, scoped.tenant.userId);
    if (!dashboard) return NextResponse.json({ error: "Dashboard not found" }, { status: 404 });
    const openedAt = await markOpenedSafe({
      tenantId: scoped.tenant.tenantId,
      userId: scoped.tenant.userId,
      kind: "dashboard",
      itemId: dashboard.id,
    });
    return NextResponse.json({
      dashboard: Object.assign({}, dashboard, { lastOpenedAt: openedAt || dashboard.lastOpenedAt }),
    });
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to load dashboard" }, { status: 500 });
  }
}

export async function PUT(request: Request, ctx: { params: { id: string } }) {
  try {
    const scoped = await requireApiSessionTab(MIKES_BUILDER_TAB_ID);
    if (!scoped.ok) return scoped.response;
    const body = await request.json().catch(function () {
      return {};
    });
    const saved = await updateDashboard({
      tenantId: scoped.tenant.tenantId,
      userId: scoped.tenant.userId,
      id: ctx.params.id,
      name: body && body.name != null ? String(body.name) : undefined,
      layout: body && body.layout ? normalizeLayout(body.layout) : undefined,
      scope: body && body.scope != null ? normalizeScope(body.scope) : undefined,
      pinned: body && body.pinned != null ? body.pinned === true : undefined,
      archived: body && body.archived != null ? body.archived === true : undefined,
    });
    if (!saved) return await notWritableResponse(scoped.tenant.tenantId, ctx.params.id, scoped.tenant.userId);
    const actor = auditActorFromTenant(scoped.tenant);
    await writeAuditEvent({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.DASHBOARD_UPDATE,
      entityType: "dashboard",
      entityId: saved.id,
      summary: "Updated dashboard " + saved.name,
      after: {
        id: saved.id,
        name: saved.name,
        scope: saved.scope,
        pinned: saved.pinned,
        widgetCount: saved.layout.widgets.length,
      },
    });
    return NextResponse.json({ dashboard: saved });
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to save dashboard" }, { status: 500 });
  }
}

export async function DELETE(request: Request, ctx: { params: { id: string } }) {
  try {
    const scoped = await requireApiSessionTab(MIKES_BUILDER_TAB_ID);
    if (!scoped.ok) return scoped.response;
    const existing = await getDashboard(scoped.tenant.tenantId, ctx.params.id, scoped.tenant.userId, {
      forWrite: true,
    });
    if (!existing) return await notWritableResponse(scoped.tenant.tenantId, ctx.params.id, scoped.tenant.userId);
    const url = new URL(request.url);
    const permanent = url.searchParams.get("permanent") === "1";
    if (!permanent) {
      const saved = await updateDashboard({
        tenantId: scoped.tenant.tenantId,
        userId: scoped.tenant.userId,
        id: ctx.params.id,
        archived: true,
      });
      if (!saved) return await notWritableResponse(scoped.tenant.tenantId, ctx.params.id, scoped.tenant.userId);
      const actor = auditActorFromTenant(scoped.tenant);
      await writeAuditEvent({
        request: request,
        tenantId: actor.tenantId,
        actorUserId: actor.actorUserId,
        actorUsername: actor.actorUsername,
        action: AUDIT_ACTIONS.DASHBOARD_UPDATE,
        entityType: "dashboard",
        entityId: ctx.params.id,
        summary: "Archived dashboard " + existing.name,
        before: { id: existing.id, name: existing.name },
        after: { id: saved.id, name: saved.name, archived: true },
      });
      return NextResponse.json({ ok: true, archived: true, dashboard: saved });
    }
    const ok = await deleteDashboard(scoped.tenant.tenantId, ctx.params.id, scoped.tenant.userId);
    if (!ok) return await notWritableResponse(scoped.tenant.tenantId, ctx.params.id, scoped.tenant.userId);
    const actor = auditActorFromTenant(scoped.tenant);
    await writeAuditEvent({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.DASHBOARD_DELETE,
      entityType: "dashboard",
      entityId: ctx.params.id,
      summary: "Deleted dashboard " + existing.name,
      before: { id: existing.id, name: existing.name, scope: existing.scope },
    });
    return NextResponse.json({ ok: true, deleted: true });
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to delete dashboard" }, { status: 500 });
  }
}
