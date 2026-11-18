import { requireCollectionsTenantScope } from "../../../../lib/collections/letterAuth";
import { parseCollectionsBucket } from "../../../../lib/collections/buckets";
import { loadLetterCustomersByBucket } from "../../../../lib/collections/invoices";
import { demoJson } from "../../../../lib/demo/session";
import { internalErrorResponse } from "../../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * Letters-page invoice list grouped by customer.
 * Prefer GET /api/collections/aging/invoices; this is the tenant-scoped fallback.
 * Same eligible-invoice population as Aging Dashboard and Task List — no lite row cap.
 */
export async function GET(request: Request) {
  try {
    const scoped = await requireCollectionsTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const { searchParams } = new URL(request.url);
    const bucket = parseCollectionsBucket(searchParams.get("bucket") || searchParams.get("aging"));
    const data = await loadLetterCustomersByBucket({
      companyTag: scoped.scope.primary.tag,
      tenantTags: scoped.scope.tenantTags,
      scope: scoped.scope,
      bucket: bucket,
    });
    return demoJson(data);
  } catch (e: any) {
    return internalErrorResponse(e, "collections/letters/invoices");
  }
}
