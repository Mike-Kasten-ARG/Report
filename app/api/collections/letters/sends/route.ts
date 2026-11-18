import { NextResponse } from "next/server";
import { requireCollectionsTenant } from "../../../../lib/collections/letterAuth";
import { listLetterSends, parseLetterSendQuery } from "../../../../lib/collections/letterSendLedger";
import { LIVE_COLLECTIONS_BULK_SEND_ENABLED, resolveLetterSendMode } from "../../../../lib/collections/letterSendSafeguards";
import { collectionsHttpResponse } from "../../../../lib/collections/httpError";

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
  } catch (e: unknown) {
    return collectionsHttpResponse(e, 'collections/letters/sends');
  }
}
