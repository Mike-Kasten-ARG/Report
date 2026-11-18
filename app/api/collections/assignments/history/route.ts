import { NextResponse } from "next/server";
import { humanCollectorError, parseOwnerFilter } from "../../../../lib/collections/assignment";
import { listAssignmentHistory } from "../../../../lib/collections/assignmentStore";
import { collectionsSetupHttpStatus } from "../../../../lib/collections/dbAccess";
import { requireCollectionsTenant } from "../../../../lib/collections/letterAuth";
import { demoJson } from "../../../../lib/demo/session";
import { internalErrorResponse } from "../../../../lib/http/internalError";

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
    const msg = e instanceof Error ? e.message : "Failed to load assignment history";
    if (collectionsSetupHttpStatus(msg) === 503) {
      return NextResponse.json({ error: humanCollectorError(msg) }, { status: 503 });
    }
    if (collectionsSetupHttpStatus(msg) === 400 || collectionsSetupHttpStatus(msg) === 404) {
      return NextResponse.json({ error: humanCollectorError(msg) }, { status: collectionsSetupHttpStatus(msg) });
    }
    return internalErrorResponse(e, 'collections/assignments/history');
  }
}
