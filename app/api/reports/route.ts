import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../lib/audit";
import { requireApiSessionTab } from "../../lib/auth/sessionTenant";
import {
  MIKES_REPORT_BUILDER_TAB_ID,
  createReport,
  emptyDoc,
  findReusableEmpty,
  getReport,
  listReports,
  listReportTemplates,
  buildTemplateDoc,
  templateName,
  normalizeDoc,
} from "../../lib/reports";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const scoped = await requireApiSessionTab(MIKES_REPORT_BUILDER_TAB_ID);
    if (!scoped.ok) return scoped.response;
    const url = new URL(request.url);
    const includeArchived = url.searchParams.get("archived") === "1";
    const items = await listReports(scoped.tenant.tenantId, scoped.tenant.userId, {
      includeArchived: includeArchived,
    });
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
    const copyFromId = String((body && body.copyFromId) || "").trim();
    const templateId = String((body && body.templateId) || "").trim();
    let doc = body && body.doc ? normalizeDoc(body.doc) : emptyDoc();
    let name = String((body && body.name) || "").trim();
    const reuseEmpty = body && body.reuseEmpty !== false;
    if (reuseEmpty && !copyFromId) {
      const mine = await listReports(scoped.tenant.tenantId, scoped.tenant.userId);
      const existing = findReusableEmpty(mine, {
        templateId: templateId || undefined,
        blank: !templateId,
      });
      if (existing && (templateId || !name || name === "Untitled report")) {
        const reused = await getReport(scoped.tenant.tenantId, existing.id, scoped.tenant.userId);
        if (reused) return NextResponse.json({ report: reused, reused: true });
      }
    }
    if (copyFromId) {
      const source = await getReport(scoped.tenant.tenantId, copyFromId, scoped.tenant.userId);
      if (!source) return NextResponse.json({ error: "Report not found" }, { status: 404 });
      doc = source.doc;
      if (doc.archived) delete doc.archived;
      name = name || source.name + " (copy)";
    } else if (templateId) {
      const fromTemplate = buildTemplateDoc(templateId);
      if (fromTemplate) doc = fromTemplate;
      name = name || templateName(templateId);
    }
    const saved = await createReport({
      tenantId: scoped.tenant.tenantId,
      userId: scoped.tenant.userId,
      username: scoped.tenant.username,
      name: name || "Untitled report",
      doc: doc,
      shared: false,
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
      after: {
        id: saved.id,
        name: saved.name,
        templateId: templateId || null,
        copyFromId: copyFromId || null,
        shared: saved.shared,
      },
    });
    return NextResponse.json({ report: saved });
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Failed to create report" }, { status: 500 });
  }
}
