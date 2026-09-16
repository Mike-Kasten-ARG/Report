import { NextResponse } from "next/server";
import { requireApiSessionTab } from "../../../lib/auth/sessionTenant";
import { MIKES_REPORT_BUILDER_TAB_ID, listReportTemplates } from "../../../lib/reports";

export const dynamic = "force-dynamic";

export async function GET() {
  const scoped = await requireApiSessionTab(MIKES_REPORT_BUILDER_TAB_ID);
  if (!scoped.ok) return scoped.response;
  return NextResponse.json({ templates: listReportTemplates() });
}
