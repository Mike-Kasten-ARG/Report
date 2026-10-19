import { NextResponse } from "next/server";
import { briefingInternalSecretMissingResponse, requireApiSessionTab } from "../../../../../lib/auth/sessionTenant";
import { ASK_MIKE_TAB_ID } from "../../../../../lib/nav/tabs";
import { sendTestAskScheduleMail } from "../../../../../lib/askSchedules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request, ctx: { params: { id: string } }) {
  try {
    const scoped = await requireApiSessionTab(ASK_MIKE_TAB_ID);
    if (!scoped.ok) return scoped.response;
    const missingSecret = briefingInternalSecretMissingResponse();
    if (missingSecret) return missingSecret;
    const result = await sendTestAskScheduleMail({
      request: request,
      tenantId: scoped.tenant.tenantId,
      companyTag: scoped.tenant.tenantCompanyTag,
      scheduleId: ctx.params.id,
      userId: scoped.tenant.userId,
      ownerUsername: scoped.tenant.username,
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    if (!result.result.sent) {
      return NextResponse.json(
        {
          ok: false,
          error: result.result.error || result.result.skipped || "Test email was not sent",
          result: result.result,
        },
        { status: 400 }
      );
    }
    return NextResponse.json({ ok: true, result: result.result });
  } catch (e: any) {
    return NextResponse.json({ error: e && e.message ? e.message : "Test email failed" }, { status: 500 });
  }
}
