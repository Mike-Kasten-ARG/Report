import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../../../lib/audit";
import { requireApiSessionTab } from "../../../../lib/auth/sessionTenant";
import { fileStamp } from "../../../../lib/export/tableExport";
import {
  filtersFromSearch,
  getReport,
  MIKES_REPORT_BUILDER_TAB_ID,
  renderLiveReport,
} from "../../../../lib/reports";
import { internalErrorResponse } from "../../../../lib/http/internalError";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function safeName(name: string) {
  const cleaned = String(name || "report")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return (cleaned || "report").slice(0, 60);
}

export async function GET(request: Request, ctx: { params: { id: string } }) {
  try {
    const scoped = await requireApiSessionTab(MIKES_REPORT_BUILDER_TAB_ID);
    if (!scoped.ok) return scoped.response;
    const report = await getReport(scoped.tenant.tenantId, ctx.params.id, scoped.tenant.userId);
    if (!report) return NextResponse.json({ error: "Report not found" }, { status: 404 });
    const format = String(new URL(request.url).searchParams.get("format") || "pdf").toLowerCase();
    const filters = filtersFromSearch(new URL(request.url).searchParams);
    const live = await renderLiveReport({
      doc: report.doc,
      request: request,
      companyTag: scoped.tenant.tenantCompanyTag,
      filters: filters,
    });
    const stamp = safeName(report.name) + "-" + fileStamp();
    const actor = auditActorFromTenant(scoped.tenant);
    if (format === "csv") {
      const filename = stamp + ".csv";
      await writeAuditEvent({
        request: request,
        tenantId: actor.tenantId,
        actorUserId: actor.actorUserId,
        actorUsername: actor.actorUsername,
        action: AUDIT_ACTIONS.EXPORT_REPORT_CSV,
        entityType: "report",
        entityId: report.id,
        summary: "Exported report CSV " + filename,
        after: { filename: filename, format: "csv", name: report.name },
      });
      return new NextResponse(live.csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="' + filename + '"',
          "Cache-Control": "no-store",
        },
      });
    }
    const filename = stamp + ".pdf";
    await writeAuditEvent({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.EXPORT_REPORT_PDF,
      entityType: "report",
      entityId: report.id,
      summary: "Exported report PDF " + filename,
      after: { filename: filename, format: "pdf", pageCount: live.pages.length, name: report.name },
    });
    return new NextResponse(new Uint8Array(live.pdf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="' + filename + '"',
        "Cache-Control": "no-store",
      },
    });
  } catch (e: any) {
    return internalErrorResponse(e, "reports/id/export");
  }
}
