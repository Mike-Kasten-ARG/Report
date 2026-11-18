import { NextResponse } from "next/server";
import { collectionsSetupHttpStatus } from "../../../../lib/collections/dbAccess";
import { requireCollectionsTenant } from "../../../../lib/collections/letterAuth";
import { listLetterSends, parseLetterSendQuery } from "../../../../lib/collections/letterSendLedger";
import { LIVE_COLLECTIONS_BULK_SEND_ENABLED, resolveLetterSendMode } from "../../../../lib/collections/letterSendSafeguards";
import { internalErrorResponse } from "../../../../lib/http/internalError";

export const dynamic = "force-dynamic";

/**
 * GET /api/collections/letters/sends
 * Complete outbound send history (dry-run / mock / skip / block / fail / bounce).
 */
export async function GET(request: Request) {
  try {
    const scoped = await requireCollectionsTenant(request);
    if (!scoped.ok) return scoped.response;
    const { searchParams } = new URL(request.url);
    const filters = parseLetterSendQuery(searchParams);
    const events = await listLetterSends({
      tenantId: scoped.tenant.tenantId,
      filters: filters,
    });
    return NextResponse.json(
      {
        events: events,
        filters: filters,
        sendMode: resolveLetterSendMode(),
        liveSendEnabled: LIVE_COLLECTIONS_BULK_SEND_ENABLED,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (e: any) {
    const message = e && e.message ? String(e.message) : "Send history failed";
    if (collectionsSetupHttpStatus(message) === 503) {
      return NextResponse.json({ error: message }, { status: 503 });
    }
    if (collectionsSetupHttpStatus(message) === 400 || collectionsSetupHttpStatus(message) === 404) {
      return NextResponse.json({ error: message }, { status: collectionsSetupHttpStatus(message) });
    }
    return internalErrorResponse(e, 'collections/letters/sends');
  }
}
