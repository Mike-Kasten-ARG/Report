import { NextResponse } from "next/server";
import { collectionsSetupHttpStatus } from "../../../../lib/collections/dbAccess";
import { listLetterHistory } from "../../../../lib/collections/letterAssign";
import { requireCollectionsTenant } from "../../../../lib/collections/letterAuth";
import { parseLetterHistoryQuery } from "../../../../lib/collections/letterHistory";
import { internalErrorResponse } from "../../../../lib/http/internalError";

export const dynamic = "force-dynamic";

/**
 * GET /api/collections/letters/history
 * Filters: customerId, invoiceId, letterTypeId|key, action=assign|pdf|email, from, to, limit
 */
export async function GET(request: Request) {
  try {
    const scoped = await requireCollectionsTenant(request);
    if (!scoped.ok) return scoped.response;
    const { searchParams } = new URL(request.url);
    const filters = parseLetterHistoryQuery(searchParams);
    const events = await listLetterHistory({
      tenantId: scoped.tenant.tenantId,
      filters: filters,
    });
    return NextResponse.json(
      {
        events: events,
        filters: filters,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (e: any) {
    const message = e && e.message ? String(e.message) : "History failed";
    if (collectionsSetupHttpStatus(message) === 503) {
      return NextResponse.json({ error: message }, { status: 503 });
    }
    if (collectionsSetupHttpStatus(message) === 400 || collectionsSetupHttpStatus(message) === 404) {
      return NextResponse.json({ error: message }, { status: collectionsSetupHttpStatus(message) });
    }
    return internalErrorResponse(e, 'collections/letters/history');
  }
}
