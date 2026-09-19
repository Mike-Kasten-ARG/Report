import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../lib/audit";
import { requireApiSessionTab } from "../../lib/auth/sessionTenant";
import { MIKES_BUILDER_TAB_ID } from "../../lib/nav/tabs";
import {
  buildTemplateLayout,
  createDashboard,
  emptyLayout,
  findReusableEmptyDashboard,
  getDashboard,
  listDashboards,
  listDashboardTemplates,
  normalizeLayout,
  normalizeName,
  normalizeScope,
  templateName,
} from "../../lib/dashboards";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const scoped = await requireApiSessionTab(MIKES_BUILDER_TAB_ID);
    if (!scoped.ok) return scoped.response;
    const url = new URL(request.url);
    const includeArchived = url.searchParams.get("archived") === "1";
    const items = await listDashboards(scoped.tenant.tenantId, scoped.tenant.userId, {
      includeArchived: includeArchived,
    });
    return NextResponse.json({
      dashboards: items,
      templates: listDashboardTemplates(),
    });
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to list dashboards" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const scoped = await requireApiSessionTab(MIKES_BUILDER_TAB_ID);
    if (!scoped.ok) return scoped.response;
    const body = await request.json().catch(function () {
      return {};
    });
    const copyFromId = String((body && body.copyFromId) || "").trim();
    const templateId = String((body && body.templateId) || "").trim();
    let layout = body && body.layout ? normalizeLayout(body.layout) : emptyLayout();
    let name = normalizeName((body && body.name) || "", "");
    const reuseEmpty = body && body.reuseEmpty !== false;
    if (reuseEmpty && !copyFromId) {
      const mine = await listDashboards(scoped.tenant.tenantId, scoped.tenant.userId);
      const existing = findReusableEmptyDashboard(mine, {
        templateId: templateId || undefined,
        blank: !templateId,
        scope: normalizeScope(body && body.scope),
      });
      if (existing && (templateId || !name || name === "Untitled dashboard")) {
        const reused = await getDashboard(scoped.tenant.tenantId, existing.id, scoped.tenant.userId);
        if (reused) return NextResponse.json({ dashboard: reused, reused: true });
      }
    }
    if (copyFromId) {
      const source = await getDashboard(scoped.tenant.tenantId, copyFromId, scoped.tenant.userId);
      if (!source) return NextResponse.json({ error: "Dashboard not found" }, { status: 404 });
      layout = source.layout;
      if (layout.archived) delete layout.archived;
      name = name || source.name + " (copy)";
    } else if (templateId) {
      const fromTemplate = buildTemplateLayout(templateId);
      if (fromTemplate) layout = fromTemplate;
      name = name || templateName(templateId);
    }
    const saved = await createDashboard({
      tenantId: scoped.tenant.tenantId,
      userId: scoped.tenant.userId,
      username: scoped.tenant.username,
      name: name || "Untitled dashboard",
      layout: layout,
      scope: normalizeScope(body && body.scope),
      pinned: body && body.pinned === true,
    });
    const actor = auditActorFromTenant(scoped.tenant);
    await writeAuditEvent({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.DASHBOARD_CREATE,
      entityType: "dashboard",
      entityId: saved.id,
      summary: "Created dashboard " + saved.name,
      after: {
        id: saved.id,
        name: saved.name,
        scope: saved.scope,
        templateId: templateId || null,
        copyFromId: copyFromId || null,
      },
    });
    return NextResponse.json({ dashboard: saved });
  } catch (e: any) {
    const msg = e && e.message ? e.message : "Failed to create dashboard";
    if (msg === "Select a tenant") {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
