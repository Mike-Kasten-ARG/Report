import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../../lib/audit";
import { requireApiSessionTab } from "../../../lib/auth/sessionTenant";
import { deleteReport, getReport, MIKES_REPORT_BUILDER_TAB_ID, normalizeDoc, updateReport } from "../../../lib/reports";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, ctx: { params: { id: string } }) {
  try {
    const scoped = await requireApiSessionTab(MIKES_REPORT_BUILDER_TAB_ID);
    if (!scoped.ok) return scoped.response;
    const report = await getReport(scoped.tenant.tenantId, ctx.params.id);
    if (!report) return NextResponse.json({ error: "Report not found" }, { status: 404 });
    return NextResponse.json({ report: report });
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
      id: ctx.params.id,
      name: body && body.name != null ? String(body.name) : undefined,
      doc: body && body.doc ? normalizeDoc(body.doc) : undefined,
    });
    if (!saved) return NextResponse.json({ error: "Report not found" }, { status: 404 });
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
      after: { id: saved.id, name: saved.name, pageCount: saved.doc.pages.length },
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
    const existing = await getReport(scoped.tenant.tenantId, ctx.params.id);
    const ok = await deleteReport(scoped.tenant.tenantId, ctx.params.id);
    if (!ok) return NextResponse.json({ error: "Report not found" }, { status: 404 });
    const actor = auditActorFromTenant(scoped.tenant);
    await writeAuditEvent({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.REPORT_UPDATE,
      entityType: "report",
      entityId: ctx.params.id,
      summary: "Deleted report " + ((existing && existing.name) || ctx.params.id),
      before: existing ? { id: existing.id, name: existing.name } : { id: ctx.params.id },
    });
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to delete report" }, { status: 500 });
  }
}
