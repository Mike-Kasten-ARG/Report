import { NextResponse } from "next/server";
import { requireAskSavedSession } from "../../../../../lib/askSaved/session";
import { sendTestAskScheduleMail } from "../../../../../lib/askSchedules";
import { briefingInternalSecretMissingResponse } from "../../../../../lib/auth/sessionTenant";
import { internalErrorResponse } from "../../../../../lib/http/internalError";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request, ctx: { params: { id: string } }) {
  try {
    const scoped = await requireAskSavedSession(request);
    if (!scoped.ok) return scoped.response;
    const missingSecret = briefingInternalSecretMissingResponse();
    if (missingSecret) return missingSecret;
    const result = await sendTestAskScheduleMail({
      request: request,
      scheduleId: ctx.params.id,
      userId: scoped.tenant.userId,
      ownerUsername: scoped.tenant.username,
      isMaster: scoped.tenant.isMaster,
      allowedTenantIds: scoped.tenant.allowedTenantIds,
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
    return internalErrorResponse(e, "ask/schedules/id/send-test");
  }
}
