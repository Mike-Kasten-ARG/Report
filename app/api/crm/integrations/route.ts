import { NextResponse } from "next/server";
import { requireCrmActivityApi } from "../../../lib/crm/activityAuth";
import { listMailboxConnections } from "../../../lib/crm/capture";
import type { CrmMailboxStatus } from "../../../lib/crm/captureModel";
import { configuredCaptureProviders } from "../../../lib/crm/captureOAuth";
import { crmErrorText, crmRouteStatus } from "../../../lib/crm/schemaErrors";
import { demoJson } from "../../../lib/demo/session";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Mailbox + calendar connection status. Tokens never leave the server. */
export async function GET(request: Request) {
  try {
    const gated = await requireCrmActivityApi(request);
    if (!gated.ok) return gated.response;
    const providers = configuredCaptureProviders();
    let mailboxes: CrmMailboxStatus[] = [];
    try {
      mailboxes = await listMailboxConnections({ tenantId: gated.tenantId, userId: gated.userId });
    } catch (e: unknown) {
      const msg = crmErrorText(e, "");
      if (crmRouteStatus(msg) !== 503) throw e;
      mailboxes = [];
    }
    const connected = mailboxes.some(function (row) {
      return row.status === "connected";
    });
    return demoJson(
      {
        configured: providers.length > 0,
        connected: connected,
        providers: providers,
        mailboxes: mailboxes,
        source: { env: "CRM_DATABASE_URL", table: "public.crm_mailbox_connections" },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (e: unknown) {
    const msg = crmErrorText(e, "Failed to load mailbox status");
    {
      const __status = crmRouteStatus(msg);
      if (__status === 503 || __status < 500) {
        return NextResponse.json({ error: msg, configured: false, connected: false, providers: [], mailboxes: [] }, { status: __status });
      }
      return internalErrorResponse(e, "crm/integrations");
    }
  }
}
