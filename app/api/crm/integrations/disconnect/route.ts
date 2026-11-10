import { NextResponse } from "next/server";
import { requireCrmActivityApi } from "../../../../lib/crm/activityAuth";
import { disconnectMailbox } from "../../../../lib/crm/capture";
import { crmErrorText, crmRouteStatus } from "../../../../lib/crm/schemaErrors";
import { demoJson } from "../../../../lib/demo/session";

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
    return NextResponse.json({ ok: false, error: msg }, { status: crmRouteStatus(msg) === 503 ? 503 : /provider must be/i.test(msg) ? 400 : 500 });
  }
}
