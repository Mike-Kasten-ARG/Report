import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../../../lib/audit";
import { requireApiSessionTab } from "../../../../lib/auth/sessionTenant";
import { getReport, getReportSchedule, MIKES_REPORT_BUILDER_TAB_ID, saveReportSchedule } from "../../../../lib/reports";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, ctx: { params: { id: string } }) {
  try {
    const scoped = await requireApiSessionTab(MIKES_REPORT_BUILDER_TAB_ID);
    if (!scoped.ok) return scoped.response;
    const report = await getReport(scoped.tenant.tenantId, ctx.params.id, scoped.tenant.userId);
    if (!report) return NextResponse.json({ error: "Report not found" }, { status: 404 });
    if (!report.mine) {
      return NextResponse.json({ schedule: null, mine: false });
    }
    const schedule = await getReportSchedule(scoped.tenant.tenantId, ctx.params.id, scoped.tenant.userId);
    return NextResponse.json({ schedule: schedule, mine: true });
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to load schedule" }, { status: 500 });
  }
}

export async function PUT(request: Request, ctx: { params: { id: string } }) {
  try {
    const scoped = await requireApiSessionTab(MIKES_REPORT_BUILDER_TAB_ID);
    if (!scoped.ok) return scoped.response;
    const body = await request.json().catch(function () {
      return {};
    });
    const saved = await saveReportSchedule({
      tenantId: scoped.tenant.tenantId,
      reportId: ctx.params.id,
      userId: scoped.tenant.userId,
      patch: {
        recipients: Array.isArray(body.recipients) ? body.recipients : [],
        daysOfWeek: Array.isArray(body.daysOfWeek) ? body.daysOfWeek : [1, 2, 3, 4, 5],
        sendTime: String(body.sendTime || "07:00"),
        timezone: String(body.timezone || "America/New_York"),
        enabled: body.enabled === true,
        attachPdf: body.attachPdf !== false,
        attachCsv: body.attachCsv === true,
      },
    });
    if (!saved) {
      const viewable = await getReport(scoped.tenant.tenantId, ctx.params.id, scoped.tenant.userId);
      if (viewable) {
        return NextResponse.json({ error: "Only the owner can schedule this report" }, { status: 403 });
      }
      return NextResponse.json({ error: "Report not found" }, { status: 404 });
    }
    const actor = auditActorFromTenant(scoped.tenant);
    await writeAuditEvent({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.REPORT_SCHEDULE_SAVE,
      entityType: "report",
      entityId: ctx.params.id,
      summary: "Saved email schedule for report",
      after: {
        enabled: saved.enabled,
        recipients: saved.recipients,
        daysOfWeek: saved.daysOfWeek,
        sendTime: saved.sendTime,
        timezone: saved.timezone,
        attachPdf: saved.attachPdf,
        attachCsv: saved.attachCsv,
      },
    });
    return NextResponse.json({ schedule: saved });
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to save schedule" }, { status: 500 });
  }
}
