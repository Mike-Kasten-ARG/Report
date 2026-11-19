import { NextResponse } from "next/server";
import { requireCrmActivityApi } from "../../../../lib/crm/activityAuth";
import { ingestCapturedItems, listMailboxConnections, liveAccessToken, loadMailboxConnection, markMailboxSync } from "../../../../lib/crm/capture";
import { CRM_SYNC_PUBLIC_ERROR, parseCrmCaptureProvider } from "../../../../lib/crm/captureModel";
import { fetchCaptureItems } from "../../../../lib/crm/captureProviders";
import { logMaskedSetupError } from "../../../../lib/auth/setupHttpCopy";
import { demoJson } from "../../../../lib/demo/session";
import { crmHttpResponse } from "../../../../lib/crm/httpError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const gated = await requireCrmActivityApi(request);
    if (!gated.ok) return gated.response;
    const body = await request.json().catch(function () {
      return {};
    });
    const wanted = parseCrmCaptureProvider(body && body.provider);
    const listed = await listMailboxConnections({ tenantId: gated.tenantId, userId: gated.userId });
    const providers = wanted
      ? listed.filter(function (row) {
          return row.provider === wanted && row.status === "connected";
        })
      : listed.filter(function (row) {
          return row.status === "connected";
        });
    if (!providers.length) {
      return NextResponse.json({ ok: false, error: "Connect Outlook or Google first" }, { status: 400 });
    }
    let inserted = 0;
    let linked = 0;
    let skipped = 0;
    for (let i = 0; i < providers.length; i++) {
      const connection = await loadMailboxConnection({
        tenantId: gated.tenantId,
        userId: gated.userId,
        provider: providers[i].provider,
      });
      if (!connection || connection.status !== "connected") continue;
      try {
        const accessToken = await liveAccessToken(connection);
        const items = await fetchCaptureItems({
          provider: connection.provider,
          accessToken: accessToken,
          mailboxEmail: connection.mailboxEmail,
        });
        const result = await ingestCapturedItems({
          tenantId: gated.tenantId,
          createdBy: connection.mailboxEmail || gated.username,
          items: items,
          scope: gated.scope,
        });
        inserted += result.inserted;
        linked += result.linked;
        skipped += result.skipped;
        await markMailboxSync({ tenantId: gated.tenantId, userId: gated.userId, provider: connection.provider });
      } catch (e: unknown) {
        logMaskedSetupError("crm/integrations/sync", e);
        await markMailboxSync({
          tenantId: gated.tenantId,
          userId: gated.userId,
          provider: connection.provider,
          error: CRM_SYNC_PUBLIC_ERROR,
        });
        throw e;
      }
    }
    return demoJson({ ok: true, inserted: inserted, linked: linked, skipped: skipped });
  } catch (e: unknown) {
    return crmHttpResponse(e, "crm/integrations/sync", { fallback: "Failed to sync mailbox" });
  }
}
