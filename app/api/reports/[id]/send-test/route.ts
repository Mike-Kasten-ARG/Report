import { NextResponse } from "next/server";
import {
  briefingInternalSecretMissingResponse,
  internalBriefActorFromSession,
  requireApiSessionTab,
} from "../../../../lib/auth/sessionTenant";
import { filtersFromBody, MIKES_REPORT_BUILDER_TAB_ID, sendTestReportMail } from "../../../../lib/reports";
import { internalErrorResponse } from "../../../../lib/http/internalError";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request, ctx: { params: { id: string } }) {
  try {
    const scoped = await requireApiSessionTab(MIKES_REPORT_BUILDER_TAB_ID);
    if (!scoped.ok) return scoped.response;
    const missingSecret = briefingInternalSecretMissingResponse();
    if (missingSecret) return missingSecret;
    const body = await request.json().catch(function () {
      return {};
    });
    const result = await sendTestReportMail({
      request: request,
      tenantId: scoped.tenant.tenantId,
      companyTag: scoped.tenant.tenantCompanyTag,
      reportId: ctx.params.id,
      userId: scoped.tenant.userId,
      ownerUsername: scoped.tenant.username,
      filters: filtersFromBody(body),
      salesmanActor: internalBriefActorFromSession(scoped.tenant),
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    if (!result.result.sent) {
      return NextResponse.json(
        { ok: false, error: result.result.error || result.result.skipped || "Test email was not sent", result: result.result },
        { status: 400 }
      );
    }
    return NextResponse.json({ ok: true, result: result.result });
  } catch (e: any) {
    return internalErrorResponse(e, "reports/id/send-test");
  }
}
