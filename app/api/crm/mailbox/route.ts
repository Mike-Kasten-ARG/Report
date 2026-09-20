import { NextResponse } from "next/server";
import { requireCrmActivityApi } from "../../../lib/crm/activityAuth";
import { mailboxOauthReady } from "../../../lib/crm/mailboxOauth";
import { listMailboxConnections } from "../../../lib/crm/mailboxStore";
import { crmErrorText, crmRouteStatus } from "../../../lib/crm/schemaErrors";
import { demoJson } from "../../../lib/demo/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    const gated = await requireCrmActivityApi();
    if (!gated.ok) return gated.response;
    const connections = await listMailboxConnections(gated.tenantId, gated.userId);
    return demoJson({
      connections: connections,
      providers: {
        google: mailboxOauthReady("google"),
        microsoft: mailboxOauthReady("microsoft"),
      },
    });
  } catch (e: any) {
    const msg = crmErrorText(e, "Failed to load mailbox connections");
    return NextResponse.json({ error: msg }, { status: crmRouteStatus(msg) === 503 ? 503 : 500 });
  }
}
