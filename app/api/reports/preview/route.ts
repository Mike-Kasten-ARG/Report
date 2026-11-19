import { NextResponse } from "next/server";
import { requireApiSessionTab } from "../../../lib/auth/sessionTenant";
import {
  askContextFromRequest,
  filtersFromBody,
  layoutReport,
  MIKES_REPORT_BUILDER_TAB_ID,
  normalizeDoc,
  resolveReportDoc,
} from "../../../lib/reports";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const scoped = await requireApiSessionTab(MIKES_REPORT_BUILDER_TAB_ID);
    if (!scoped.ok) return scoped.response;
    const body = await request.json().catch(function () {
      return {};
    });
    const doc = normalizeDoc(body && body.doc);
    const filters = filtersFromBody(body);
    const askCtx = askContextFromRequest(request, scoped.tenant.tenantCompanyTag, filters, scoped.tenant.salesmanScope);
    const resolved = await resolveReportDoc(doc, askCtx);
    const pages = layoutReport(doc, resolved, filters);
    return NextResponse.json({ resolved: resolved, pages: pages, filters: filters });
  } catch (e: any) {
    return internalErrorResponse(e, "reports/preview");
  }
}
