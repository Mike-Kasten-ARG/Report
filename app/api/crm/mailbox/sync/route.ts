import { NextResponse } from "next/server";
import { requireCrmActivityApi } from "../../../../lib/crm/activityAuth";
import { parseMailboxProvider } from "../../../../lib/crm/mailboxModel";
import { syncMailboxProvider } from "../../../../lib/crm/mailboxSync";
import { crmErrorText, crmRouteStatus } from "../../../../lib/crm/schemaErrors";
import { demoJson } from "../../../../lib/demo/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const gated = await requireCrmActivityApi();
    if (!gated.ok) return gated.response;
    const body = await request.json().catch(function () {
      return {};
    });
    const provider = parseMailboxProvider(body && (body.provider || body.source));
    if (!provider) return NextResponse.json({ error: "provider must be google or microsoft" }, { status: 400 });
    const result = await syncMailboxProvider({
      tenantId: gated.tenantId,
      userId: gated.userId,
      createdBy: gated.username,
      provider: provider,
    });
    return demoJson({
      captured: result.captured.length,
      skipped: result.skipped,
      unmatched: result.unmatched,
      notes: result.captured,
    });
  } catch (e: any) {
    const msg = crmErrorText(e, "Failed to sync mailbox");
    return NextResponse.json({ error: msg }, { status: crmRouteStatus(msg) === 503 ? 503 : 400 });
  }
}
