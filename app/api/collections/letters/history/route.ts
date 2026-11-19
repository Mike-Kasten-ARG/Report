import { NextResponse } from "next/server";
import { listLetterHistory } from "../../../../lib/collections/letterAssign";
import { requireCollectionsTenant } from "../../../../lib/collections/letterAuth";
import { parseLetterHistoryQuery } from "../../../../lib/collections/letterHistory";
import { collectionsHttpResponse } from "../../../../lib/collections/httpError";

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
  } catch (e: unknown) {
    return collectionsHttpResponse(e, 'collections/letters/history');
  }
}
