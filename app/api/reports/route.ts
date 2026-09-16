import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../lib/audit";
import { requireApiSessionTab } from "../../lib/auth/sessionTenant";
import {
  MIKES_REPORT_BUILDER_TAB_ID,
  createReport,
  emptyDoc,
  listReports,
  listReportTemplates,
  buildTemplateDoc,
  templateName,
  normalizeDoc,
} from "../../lib/reports";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const scoped = await requireApiSessionTab(MIKES_REPORT_BUILDER_TAB_ID);
    if (!scoped.ok) return scoped.response;
    const items = await listReports(scoped.tenant.tenantId);
    return NextResponse.json({
      reports: items,
      templates: listReportTemplates(),
    });
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to list reports" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const scoped = await requireApiSessionTab(MIKES_REPORT_BUILDER_TAB_ID);
    if (!scoped.ok) return scoped.response;
    const body = await request.json().catch(function () {
      return {};
    });
    const templateId = String((body && body.templateId) || "").trim();
    const fromTemplate = templateId ? buildTemplateDoc(templateId) : null;
    const doc = fromTemplate || (body && body.doc ? normalizeDoc(body.doc) : emptyDoc());
    const name = String((body && body.name) || (templateId ? templateName(templateId) : "") || "Untitled report");
    const saved = await createReport({
      tenantId: scoped.tenant.tenantId,
      name: name,
      doc: doc,
      createdBy: scoped.tenant.username || scoped.tenant.userId,
    });
    const actor = auditActorFromTenant(scoped.tenant);
    await writeAuditEvent({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.REPORT_CREATE,
      entityType: "report",
      entityId: saved.id,
      summary: "Created report " + saved.name,
      after: { id: saved.id, name: saved.name, templateId: templateId || null },
    });
    return NextResponse.json({ report: saved });
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to create report" }, { status: 500 });
  }
}
