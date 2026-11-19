import { NextResponse } from "next/server";
import { requireCrmActivityApi } from "../../../../lib/crm/activityAuth";
import { disconnectMailbox } from "../../../../lib/crm/capture";
import { demoJson } from "../../../../lib/demo/session";
import { CRM_CAPTURE_CLIENT_400, crmHttpResponse } from "../../../../lib/crm/httpError";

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
    return crmHttpResponse(e, "crm/integrations/disconnect", {
      fallback: "Failed to disconnect mailbox",
      okFalse: true,
      client400: CRM_CAPTURE_CLIENT_400,
    });
  }
}
