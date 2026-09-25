import { NextResponse } from "next/server";
import { requireApiSessionTab } from "../../../lib/auth/sessionTenant";
import { proposeReportBlocks } from "../../../lib/reports/assist";
import { askContextFromRequest, filtersFromBody } from "../../../lib/reports/resolve";
import { MIKES_REPORT_BUILDER_TAB_ID } from "../../../lib/reports/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const scoped = await requireApiSessionTab(MIKES_REPORT_BUILDER_TAB_ID);
    if (!scoped.ok) return scoped.response;
    const body = await request.json().catch(function () {
      return {};
    });
    const question = String((body && body.question) || "").trim();
    if (!question) {
      return NextResponse.json({ error: "Ask Mike what section to add." }, { status: 400 });
    }
    const filters = filtersFromBody(body);
    const ctx = askContextFromRequest(request, scoped.tenant.tenantCompanyTag, filters, scoped.tenant.salesmanScope);
    const proposal = await proposeReportBlocks({ request: request, ctx: ctx, question: question });
    return NextResponse.json({ proposal: proposal });
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Ask Mike assist failed" }, { status: 500 });
  }
}
