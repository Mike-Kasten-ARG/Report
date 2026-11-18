import { NextResponse } from "next/server";
import { requireCrmActivityApi } from "../../../../lib/crm/activityAuth";
import { disconnectMailbox } from "../../../../lib/crm/capture";
import { crmErrorText, crmRouteStatus } from "../../../../lib/crm/schemaErrors";
import { demoJson } from "../../../../lib/demo/session";
import { internalErrorResponse } from "../../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const gated = await requireCrmActivityApi(request);
    if (!gated.ok) return gated.response;
    const body = await request.json().catch(function () {
      return {};
    });
    const count = await disconnectMailbox({
      tenantId: gated.tenantId,
      userId: gated.userId,
      provider: body && (body.provider || body.mailbox),
    });
    return demoJson({ ok: true, disconnected: count });
  } catch (e: unknown) {
    const msg = crmErrorText(e, "Failed to disconnect mailbox");
    if (crmRouteStatus(msg) === 503) {
      return NextResponse.json({ ok: false, error: msg }, { status: 503 });
    }
    if (/provider must be/i.test(msg)) {
      return NextResponse.json({ ok: false, error: msg }, { status: 400 });
    }
    return internalErrorResponse(e, "crm/integrations/disconnect");
  }
}
