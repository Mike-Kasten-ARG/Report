import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../../lib/audit";
import { requireApiSessionTab } from "../../../lib/auth/sessionTenant";
import { markOpenedSafe } from "../../../lib/builderOpens";
import { deleteReport, getReport, MIKES_REPORT_BUILDER_TAB_ID, normalizeDoc, updateReport } from "../../../lib/reports";

export const dynamic = "force-dynamic";

async function notWritableResponse(tenantId: string, id: string, userId: string) {
  const viewable = await getReport(tenantId, id, userId);
  if (viewable) {
    return NextResponse.json({ error: "Only the owner can change this report" }, { status: 403 });
  }
  return NextResponse.json({ error: "Report not found" }, { status: 404 });
}

export async function GET(_request: Request, ctx: { params: { id: string } }) {
  try {
    const scoped = await requireApiSessionTab(MIKES_REPORT_BUILDER_TAB_ID);
    if (!scoped.ok) return scoped.response;
    const report = await getReport(scoped.tenant.tenantId, ctx.params.id, scoped.tenant.userId);
    if (!report) return NextResponse.json({ error: "Report not found" }, { status: 404 });
    const openedAt = await markOpenedSafe({
      tenantId: scoped.tenant.tenantId,
      userId: scoped.tenant.userId,
      kind: "report",
      itemId: report.id,
    });
    return NextResponse.json({
      report: Object.assign({}, report, { lastOpenedAt: openedAt || report.lastOpenedAt }),
    });
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to load report" }, { status: 500 });
  }
}

export async function PUT(request: Request, ctx: { params: { id: string } }) {
  try {
    const scoped = await requireApiSessionTab(MIKES_REPORT_BUILDER_TAB_ID);
    if (!scoped.ok) return scoped.response;
    const body = await request.json().catch(function () {
      return {};
    });
    const saved = await updateReport({
      tenantId: scoped.tenant.tenantId,
      userId: scoped.tenant.userId,
      id: ctx.params.id,
      name: body && body.name != null ? String(body.name) : undefined,
      doc: body && body.doc ? normalizeDoc(body.doc) : undefined,
      shared: body && body.shared != null ? body.shared === true : undefined,
      archived: body && body.archived != null ? body.archived === true : undefined,
    });
    if (!saved) return await notWritableResponse(scoped.tenant.tenantId, ctx.params.id, scoped.tenant.userId);
    const actor = auditActorFromTenant(scoped.tenant);
    await writeAuditEvent({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.REPORT_UPDATE,
      entityType: "report",
      entityId: saved.id,
      summary: "Updated report " + saved.name,
      after: {
        id: saved.id,
        name: saved.name,
        pageCount: saved.doc.pages.length,
        shared: saved.shared,
      },
    });
    return NextResponse.json({ report: saved });
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to save report" }, { status: 500 });
  }
}

export async function DELETE(request: Request, ctx: { params: { id: string } }) {
  try {
    const scoped = await requireApiSessionTab(MIKES_REPORT_BUILDER_TAB_ID);
    if (!scoped.ok) return scoped.response;
    const existing = await getReport(scoped.tenant.tenantId, ctx.params.id, scoped.tenant.userId, {
      forWrite: true,
    });
    const url = new URL(request.url);
    const permanent = url.searchParams.get("permanent") === "1";
    if (!existing) return await notWritableResponse(scoped.tenant.tenantId, ctx.params.id, scoped.tenant.userId);
    if (!permanent) {
      const saved = await updateReport({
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
        action: AUDIT_ACTIONS.REPORT_UPDATE,
        entityType: "report",
        entityId: ctx.params.id,
        summary: "Archived report " + existing.name,
        before: { id: existing.id, name: existing.name },
        after: { id: saved.id, name: saved.name, archived: true },
      });
      return NextResponse.json({ ok: true, archived: true, report: saved });
    }
    const ok = await deleteReport(scoped.tenant.tenantId, ctx.params.id, scoped.tenant.userId);
    if (!ok) return await notWritableResponse(scoped.tenant.tenantId, ctx.params.id, scoped.tenant.userId);
    const actor = auditActorFromTenant(scoped.tenant);
    await writeAuditEvent({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.REPORT_UPDATE,
      entityType: "report",
      entityId: ctx.params.id,
      summary: "Deleted report " + existing.name,
      before: { id: existing.id, name: existing.name },
    });
    return NextResponse.json({ ok: true, deleted: true });
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to delete report" }, { status: 500 });
  }
}
