import { NextResponse } from "next/server";
import { humanCollectorError, parseOwnerFilter } from "../../../../lib/collections/assignment";
import { listAssignmentHistory } from "../../../../lib/collections/assignmentStore";
import { requireCollectionsTenant } from "../../../../lib/collections/letterAuth";
import { demoJson } from "../../../../lib/demo/session";
import { collectionsHttpResponse } from "../../../../lib/collections/httpError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const scoped = await requireCollectionsTenant(request);
    if (!scoped.ok) return scoped.response;
    const { searchParams } = new URL(request.url);
    const history = await listAssignmentHistory(scoped.tenant.tenantId, {
      customerKey: searchParams.get("customer") || searchParams.get("customerId"),
      owner: parseOwnerFilter(searchParams.get("owner")) || null,
      limit: searchParams.get("limit") ? Number(searchParams.get("limit")) : 80,
    });
    return demoJson({ field: "owner", history: history });
  } catch (e: unknown) {
    return collectionsHttpResponse(e, 'collections/assignments/history', { setupCopy: humanCollectorError });
  }
}
