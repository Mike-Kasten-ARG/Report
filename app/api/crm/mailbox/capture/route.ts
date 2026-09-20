import { NextResponse } from "next/server";
import { requireCrmActivityApi } from "../../../../lib/crm/activityAuth";
import { captureMailboxItems } from "../../../../lib/crm/mailboxCapture";
import { crmErrorText, crmRouteStatus } from "../../../../lib/crm/schemaErrors";
import { demoJson } from "../../../../lib/demo/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const gated = await requireCrmActivityApi();
    if (!gated.ok) return gated.response;
    const body = await request.json().catch(function () {
      return {};
    });
    const items = Array.isArray(body && body.items) ? body.items : body && body.kind ? [body] : [];
    if (!items.length) return NextResponse.json({ error: "items are required" }, { status: 400 });
    const result = await captureMailboxItems({
      tenantId: gated.tenantId,
      createdBy: gated.username,
      items: items,
    });
    return demoJson({
      captured: result.captured.length,
      skipped: result.skipped,
      unmatched: result.unmatched,
      notes: result.captured,
    });
  } catch (e: any) {
    const msg = crmErrorText(e, "Failed to capture mailbox items");
    return NextResponse.json({ error: msg }, { status: crmRouteStatus(msg) === 503 ? 503 : 400 });
  }
}
