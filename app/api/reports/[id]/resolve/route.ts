import { NextResponse } from "next/server";
import { requireApiSessionTab } from "../../../../lib/auth/sessionTenant";
import {
  askContextFromRequest,
  filtersFromSearch,
  getReport,
  layoutReport,
  MIKES_REPORT_BUILDER_TAB_ID,
  resolveReportDoc,
} from "../../../../lib/reports";
import { internalErrorResponse } from "../../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request, ctx: { params: { id: string } }) {
  try {
    const scoped = await requireApiSessionTab(MIKES_REPORT_BUILDER_TAB_ID);
    if (!scoped.ok) return scoped.response;
    const report = await getReport(scoped.tenant.tenantId, ctx.params.id, scoped.tenant.userId);
    if (!report) return NextResponse.json({ error: "Report not found" }, { status: 404 });
    const filters = filtersFromSearch(new URL(request.url).searchParams);
    const askCtx = askContextFromRequest(request, scoped.tenant.tenantCompanyTag, filters, scoped.tenant.salesmanScope);
    const resolved = await resolveReportDoc(report.doc, askCtx);
    const pages = layoutReport(report.doc, resolved, filters);
    return NextResponse.json({
      report: report,
      resolved: resolved,
      pages: pages,
      filters: filters,
    });
  } catch (e: any) {
    return internalErrorResponse(e, "reports/id/resolve");
  }
}
