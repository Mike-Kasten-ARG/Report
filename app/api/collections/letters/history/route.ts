import { NextResponse } from "next/server";
import { collectionsSetupHttpStatus } from "../../../../lib/collections/dbAccess";
import { listLetterHistory } from "../../../../lib/collections/letterAssign";
import { requireCollectionsTenant } from "../../../../lib/collections/letterAuth";
import { parseLetterHistoryQuery } from "../../../../lib/collections/letterHistory";
import { demoJson } from "../../../../lib/demo/session";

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
    return demoJson(
      {
        events: events,
        filters: filters,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (e: any) {
    const message = e && e.message ? String(e.message) : "History failed";
    return NextResponse.json({ error: message }, { status: collectionsSetupHttpStatus(message) });
  }
}
